import type { SocialAccount } from "@/generated/prisma/client";
import { interactions, network, type SocialMetrics } from "@/shared/social";
import { db } from "../db";
import { bad } from "../http";
import { publish, redis, withLock } from "../redis";
import { getSetting } from "../settings";
import { managers, notify } from "../util";
import { adapter } from "./publish";
import { metaAccounts } from "./meta";
import { brands, HAS_HISTORY, metricoolConfig, metricoolTimes } from "./metricool";
import { metaConfig } from "../ads/meta";

const TZ = "Europe/Amsterdam", DAY = 864e5;
const log = (integration: string, ok: boolean, message: string) => db.syncLog.create({ data: { integration, ok, message: message.slice(0, 480) } });
/** Haalt op welke kanalen er zijn. Een kanaal dat verdwijnt wordt uitgezet en niet verwijderd, zodat de geschiedenis blijft. */
export async function syncAccounts(): Promise<{ found: number; errors: string[] }> {
  const errors: string[] = []; let found = 0; const m = await metaConfig(), c = await metricoolConfig();
  const store = async (via: string, l: { network: string; externalId: string; name: string; handle: string | null; meta: any }[]) => { const keep: string[] = []; for (const a of l) { const twin = via === "METRICOOL" ? await db.socialAccount.findFirst({ where: { via: "META", present: true, network: a.network, OR: [{ externalId: a.network === "FACEBOOK" ? a.meta.pageId || "-" : a.meta.igId || "-" }] } }) : null; const r = await db.socialAccount.upsert({ where: { via_network_externalId: { via, network: a.network, externalId: a.externalId } }, create: { via, ...a, enabled: !twin && a.meta?.may !== false, syncedAt: new Date() }, update: { name: a.name, handle: a.handle, meta: a.meta, present: true, syncedAt: new Date() } }); keep.push(r.id); } await db.socialAccount.updateMany({ where: { via, id: { notIn: keep } }, data: { present: false } }); found += l.length; };
  if (m.sec?.token && m.enabled) try { await store("META", await metaAccounts()); } catch (e) { errors.push(`Meta: ${(e as Error).message}`); } else await db.socialAccount.updateMany({ where: { via: "META" }, data: { present: false } });
  if (c.token && c.enabled) try { const b = await brands(); await store("METRICOOL", b.filter((x) => !c.brandIds.length || c.brandIds.includes(x.id)).flatMap((x) => x.accounts)); } catch (e) { errors.push(`Metricool: ${(e as Error).message}`); } else await db.socialAccount.updateMany({ where: { via: "METRICOOL" }, data: { present: false } });
  await publish(["social"]); return { found, errors };
}
const live = () => db.socialAccount.findMany({ where: { enabled: true, present: true } });
/** Cijfers van alle berichten van de laatste 90 dagen, ook van berichten die buiten het CRM om zijn geplaatst. */
export async function syncResults(days = 90): Promise<{ posts: number; errors: string[] }> {
  const since = new Date(Date.now() - days * DAY), errors: string[] = []; let posts = 0;
  for (const a of await live()) { if (a.via === "METRICOOL" && !HAS_HISTORY.includes(a.network)) continue; try {
    const l = await adapter(a).history(a, since); for (const x of l) { const v = { url: x.url, metrics: x.metrics as any, metricsAt: new Date() }; const own = await match(a, x); if (own) await db.socialTarget.update({ where: { id: own.id }, data: { ...v, ...(own.externalId !== x.externalId && { externalId: x.externalId }) } }); else await db.socialTarget.upsert({ where: { accountId_externalId: { accountId: a.id, externalId: x.externalId } }, create: { accountId: a.id, externalId: x.externalId, status: "GEPLAATST", text: x.text, format: x.format, publishedAt: x.at, ...v }, update: v }); } posts += l.length; await log(`social-${a.id}`, true, `${l.length} berichten bijgewerkt`);
  } catch (e) { errors.push(`${a.name} (${network(a.network).label}): ${(e as Error).message}`); await log(`social-${a.id}`, false, (e as Error).message); } }
  await publish(["social"]); return { posts, errors };
}
const norm = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80).toLowerCase();
/** Koppelt een opgehaald bericht aan het bericht uit het CRM: op nummer, of via Metricool op tekst en tijd. */
async function match(a: SocialAccount, x: { externalId: string; text: string; at: Date; url: string | null }) { const hit = await db.socialTarget.findUnique({ where: { accountId_externalId: { accountId: a.id, externalId: x.externalId } } }); if (hit) return hit; const near = await db.socialTarget.findMany({ where: { accountId: a.id, postId: { not: null }, status: "GEPLAATST", metricsAt: null, publishedAt: { gte: new Date(+x.at - 2 * 36e5), lte: new Date(+x.at + 2 * 36e5) } } }); return near.find((n) => (x.url && n.url === x.url) || (n.text && norm(x.text).startsWith(norm(n.text).slice(0, 60)))) ?? null; }

export async function syncComments(): Promise<{ added: number; errors: string[] }> {
  let added = 0; const errors: string[] = []; const since = new Date(Date.now() - 45 * DAY);
  for (const a of await live()) try {
    const t = await db.socialTarget.findMany({ where: { accountId: a.id, externalId: { not: null }, publishedAt: { gte: since } }, orderBy: { publishedAt: "desc" }, take: 30 }); const l = await adapter(a).comments(a, t.map((x) => ({ externalId: x.externalId! }))); const first = !(await db.socialComment.count({ where: { accountId: a.id } }));
    for (const c of l) { const target = t.find((x) => x.externalId === c.targetExternalId); const old = await db.socialComment.findUnique({ where: { accountId_externalId: { accountId: a.id, externalId: c.externalId } } }); if (old) { if (old.text !== c.text || old.hidden !== c.hidden) await db.socialComment.update({ where: { id: old.id }, data: { text: c.text, hidden: c.hidden } }); continue; } const done = c.own || (first && Date.now() - +c.at > 7 * DAY); await db.socialComment.create({ data: { accountId: a.id, targetId: target?.id ?? null, externalId: c.externalId, parentId: c.parentId, author: c.author, own: c.own, text: c.text, url: c.url ?? target?.url ?? null, hidden: c.hidden, at: c.at, status: done ? "AFGEHANDELD" : "NIEUW" } }); if (!done) added++; }
  } catch (e) { errors.push(`${a.name} (${network(a.network).label}): ${(e as Error).message}`); await log(`social-${a.id}`, false, `Reacties: ${(e as Error).message}`); }
  if (added) { await notify(await managers(), { title: added === 1 ? "Er is een nieuwe reactie op sociale media" : `Er zijn ${added} nieuwe reacties op sociale media`, link: "/marketing/social?tab=reacties" }); await publish(["social"]); } return { added, errors };
}
export async function insightJob() { await withLock("social-cijfers", 1700, async () => { if (!(await db.socialAccount.count({ where: { enabled: true, present: true } }))) return; await syncAccounts(); await syncResults(30); }); }

export type Slot = { day: number; hour: number; score: number; n?: number };
const MIN_POSTS = 12, MIN_SLOT = 3; const wd = (d: Date) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value])); return { day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) + 1, hour: Number(p.hour) }; };
/** Beste momenten uit eigen cijfers. Pas vanaf twaalf gemeten berichten, en een tijdvak telt mee vanaf drie berichten. */
export function ownTimes(rows: { at: Date; metrics: SocialMetrics }[]): { slots: Slot[]; measured: number } {
  const l = rows.map((r) => ({ ...wd(r.at), v: r.metrics.views ?? r.metrics.reach ?? interactions(r.metrics) })).filter((x): x is { day: number; hour: number; v: number } => typeof x.v === "number"); if (l.length < MIN_POSTS) return { slots: [], measured: l.length }; const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }; const all = med(l.map((x) => x.v)) || 1; const g = new Map<string, number[]>(); for (const x of l) { const k = `${x.day}|${Math.floor(x.hour / 3) * 3}`; g.set(k, [...(g.get(k) ?? []), x.v]); }
  return { measured: l.length, slots: [...g].filter(([, v]) => v.length >= MIN_SLOT).map(([k, v]) => { const [day, hour] = k.split("|").map(Number); return { day, hour, n: v.length, score: Math.round((med(v) / all) * 100) / 100 }; }).filter((s) => s.score > 1).sort((a, b) => b.score - a.score).slice(0, 5) };
}
export type Times = { source: "EIGEN" | "METRICOOL" | "VAST"; note: string; slots: Slot[]; grid?: { day: number; hour: number; value: number }[]; measured: number };
export async function bestTimes(accountId?: string): Promise<Times> {
  const fixed = (await getSetting("social")).times; const base = (note: string, measured = 0): Times => ({ source: "VAST", note, measured, slots: fixed.map((t) => ({ day: t.day, hour: Number(t.time.slice(0, 2)) + Number(t.time.slice(3)) / 60, score: 1 })) }); const a = accountId ? await db.socialAccount.findUnique({ where: { id: accountId } }) : null; if (accountId && !a) throw bad("Dit kanaal bestaat niet meer");
  const rows = await db.socialTarget.findMany({ where: { ...(a && { accountId: a.id }), status: "GEPLAATST", metricsAt: { not: null }, publishedAt: { gte: new Date(Date.now() - 180 * DAY) } }, select: { publishedAt: true, metrics: true } }); const own = ownTimes(rows.map((r) => ({ at: r.publishedAt!, metrics: r.metrics as SocialMetrics }))); if (own.slots.length) return { source: "EIGEN", measured: own.measured, slots: own.slots, note: `Gemeten op ${own.measured} berichten van de laatste 180 dagen. Het getal zegt hoeveel keer zo vaak een bericht dan is bekeken als gemiddeld.` };
  const m = a ? (a.via === "METRICOOL" && ["FACEBOOK", "INSTAGRAM", "TIKTOK", "LINKEDIN", "YOUTUBE"].includes(a.network) ? a : null) : await db.socialAccount.findFirst({ where: { via: "METRICOOL", present: true, enabled: true, network: { in: ["FACEBOOK", "INSTAGRAM", "TIKTOK", "LINKEDIN", "YOUTUBE"] } }, orderBy: { network: "asc" } });
  if (m) try { const k = `social:times:${m.id}`; const hit = await redis().get(k); const grid = hit ? JSON.parse(hit) : await metricoolTimes(m); if (!hit && grid.length) await redis().set(k, JSON.stringify(grid), "EX", 43200); const top = [...grid].sort((x: any, y: any) => y.value - x.value); const slots: Slot[] = []; for (const g of top) { if (slots.length >= 5) break; if (!slots.some((s) => s.day === g.day)) slots.push({ day: g.day, hour: g.hour, score: g.value }); } if (slots.length) return { source: "METRICOOL", measured: own.measured, slots, grid, note: `Volgens Metricool, op basis van wanneer mensen op ${network(m.network).label} actief zijn. Dit is een schatting en nog niet gemeten op uw eigen berichten.` }; } catch { /* dan de vaste momenten */ }
  return base(own.measured ? `Er zijn pas ${own.measured} berichten gemeten. Vanaf ${MIN_POSTS} berichten rekenen we uw beste momenten uit. Tot die tijd gelden uw vaste momenten.` : "Er zijn nog geen cijfers. Tot die tijd gelden de vaste momenten uit uw instellingen.", own.measured);
}
const localToDate = (ymd: string, h: number) => { const t = `${ymd}T${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}:00Z`, g = new Date(t); const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(g).map((x) => [x.type, x.value])); return new Date(2 * +g - +new Date(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)); };
/** De eerstvolgende goede momenten waarop nog niets staat. */
export async function nextSlots(n: number, slots: Slot[], from = new Date()): Promise<Date[]> {
  const taken = (await db.socialPost.findMany({ where: { scheduledAt: { gte: from }, status: { in: ["CONCEPT", "GEPLAND", "GOEDGEKEURD"] } }, select: { scheduledAt: true } })).map((x) => +x.scheduledAt!); const out: Date[] = []; for (let d = 0; d < 120 && out.length < n; d++) { const day = new Date(+from + d * DAY), ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(day), w = wd(day).day; for (const s of slots.filter((x) => x.day === w).sort((a, b) => a.hour - b.hour)) { const at = localToDate(ymd, s.hour); if (+at > +from + 30 * 60e3 && !taken.some((t) => Math.abs(t - +at) < 36e5) && out.length < n) out.push(at); } } return out;
}
/** Resultaten per kanaal en de best bekeken berichten. Onbekend blijft onbekend en telt niet als nul. */
export async function results(from: Date, to: Date) {
  const rows = await db.socialTarget.findMany({ where: { status: "GEPLAATST", publishedAt: { gte: from, lt: new Date(+to + DAY) } }, include: { account: true, post: { select: { id: true, service: true, topic: true } } }, orderBy: { publishedAt: "desc" }, take: 500 }); const sum = (l: typeof rows, f: (m: SocialMetrics) => number | null | undefined) => { const v = l.map((r) => f(r.metrics as SocialMetrics)).filter((x): x is number => typeof x === "number"); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const pack = (l: typeof rows) => ({ posts: l.length, measured: l.filter((r) => r.metricsAt).length, views: sum(l, (m) => m.views), reach: sum(l, (m) => m.reach), interactions: sum(l, interactions), comments: sum(l, (m) => m.comments), clicks: sum(l, (m) => m.clicks) }); const by = new Map<string, typeof rows>(); for (const r of rows) by.set(r.accountId, [...(by.get(r.accountId) ?? []), r]);
  const item = (r: (typeof rows)[number]) => ({ id: r.id, postId: r.postId, text: r.text, url: r.url, format: r.format, at: r.publishedAt, network: r.account.network, account: r.account.name, metrics: r.metrics, metricsAt: r.metricsAt, interactions: interactions(r.metrics as SocialMetrics), topic: r.post?.topic ?? null }); const last = await db.socialTarget.aggregate({ _max: { metricsAt: true } });
  return { total: pack(rows), accounts: [...by.values()].map((l) => ({ id: l[0].accountId, network: l[0].account.network, name: l[0].account.name, ...pack(l) })), posts: rows.map(item), syncedAt: last._max.metricsAt };
}
