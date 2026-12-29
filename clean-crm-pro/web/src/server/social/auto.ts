import type { SocialPost } from "@/generated/prisma/client";
import { db } from "../db";
import { type Actor } from "../http";
import { publish } from "../redis";
import { getSetting, setSetting } from "../settings";
import { audit, managers, notify, nlTime, SYSTEM } from "../util";
import { localToDate } from "./insight";
import { mediaOf } from "./media";
import { checkPost, type FullPost, loadPost, OPEN_AGAIN, postHash } from "./publish";

// Automatisch plaatsen. Alleen voor gewone berichten die via een AI-app zijn klaargezet, en alleen als de beheerder dit per kanaal heeft aangezet.
export const THINK = 30 * 60e3; export const AUTO = "Automatisch plaatsen"; const TZ = "Europe/Amsterdam", ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
/** Waarom dit bericht niet vanzelf geplaatst mag worden. Strenger dan bij een goedkeuring door een mens: ook een aandachtspunt houdt het tegen. */
export async function autoStop(p: FullPost): Promise<string | null> {
  const a = await getSetting("socialAuto"); if (!a.on) return "automatisch plaatsen staat uit"; if (!p.targets.length) return "er is nog geen kanaal gekozen"; const no = p.targets.find((t) => !a.accountIds.includes(t.accountId)); if (no) return `automatisch plaatsen staat uit voor ${no.account.name}`; const i = (await checkPost(p))[0]; if (i) return i.text;
  const m = await mediaOf(p), all = [...m.photos, ...(m.clip ? [m.clip] : [])], open = all.find((x) => x.rightsVia); if (open) return `bevestig eerst zelf de herkomst van “${open.alt || open.name}”`; const who = all.find((x) => x.rights !== "AI" && !["GEEN", "TOESTEMMING"].includes(x.people)); if (who) return `geef eerst aan of er herkenbare mensen staan op “${who.alt || who.name}”`; return null;
}
/** Eerste vaste tijd na de bedenktijd waarop elk kanaal nog ruimte heeft. */
export async function autoSlot(p: FullPost, now = new Date()): Promise<Date | null> {
  const a = await getSetting("socialAuto"), from = Math.max(+now + THINK, p.scheduledAt ? +p.scheduledAt : 0), ids = p.targets.map((t) => t.accountId); if (!a.times.length) return null;
  for (let d = 0; d < 60; d++) { const day = ymd(new Date(from + d * 864e5)), start = localToDate(day, 0), busy = await db.socialTarget.findMany({ where: { accountId: { in: ids }, postId: { not: p.id }, post: { auto: true, status: { in: ["GEPLAND", "BEZIG", "GEPUBLICEERD", "DEELS"] }, scheduledAt: { gte: start, lt: new Date(+start + 864e5) } } }, select: { accountId: true, post: { select: { scheduledAt: true } } } }); if (ids.some((id) => busy.filter((b) => b.accountId === id).length >= a.perDay)) continue;
    for (const t of [...a.times].sort()) { const [h, m] = t.split(":").map(Number), at = localToDate(day, h + m / 60); if (+at >= from && !busy.some((b) => +b.post!.scheduledAt! === +at)) return at; } }
  return null;
}
/** Plant een klaargezet bericht in als alles klopt. Anders wacht het op een gewone goedkeuring. */
export async function autoPlan(id: string): Promise<{ at: Date } | { reason: string }> {
  const p = await loadPost(id); if (p.status !== "CONCEPT") return { reason: "het bericht staat niet als concept klaar" }; const stop = await autoStop(p); if (stop) return { reason: stop }; const at = await autoSlot(p); if (!at) return { reason: "er is geen vrije vaste tijd" };
  const r = await db.socialPost.updateMany({ where: { id, status: "CONCEPT", updatedAt: p.updatedAt }, data: { status: "GEPLAND", scheduledAt: at, auto: true, autoAt: new Date(Date.now() + THINK), approvedHash: postHash(p), approvedAt: new Date(), approvedBy: AUTO, error: null, rejectedAt: null, rejectedBy: null, rejectNote: null } }); if (!r.count) return { reason: "het bericht werd net gewijzigd" };
  await db.socialTarget.updateMany({ where: { postId: id }, data: { status: "WACHT", step: {}, attempts: 0, nextAt: null, error: null } }); await audit(SYSTEM, "AUTOMATISCH", "social", id, `Bericht automatisch ingepland voor ${nlTime(at)}`, { kanalen: p.targets.map((t) => t.account.name) }); await publish(["social"]); return { at };
}
/** Noodstop: niets gaat meer vanzelf online. Wat al was ingepland, wacht weer op een gewone goedkeuring. */
export async function emergencyStop(by: Actor, ip?: string) {
  await setSetting("socialAuto", { ...(await getSetting("socialAuto")), on: false }); const l = await db.socialPost.updateMany({ where: { auto: true, status: "GEPLAND" }, data: { ...OPEN_AGAIN, error: "Tegengehouden met de noodstop" } }); await audit(by, "NOODSTOP", "social", null, `Automatisch plaatsen gestopt, ${l.count} ingeplande bericht${l.count === 1 ? "" : "en"} teruggehaald`, undefined, ip); await notify((await managers()).filter((x) => x !== by.id), { title: "Automatisch plaatsen is gestopt", body: `${by.name} gebruikte de noodstop.`, link: "/marketing/social?tab=kanalen" }); await publish(["social", "settings"]); return l.count;
}
/** Vraagt akkoord op de telefoon, of meldt wanneer het bericht vanzelf online gaat. */
export async function askApproval(p: Pick<SocialPost, "id" | "text" | "format">, userIds: (string | null)[], at: Date | null, app?: string) { await notify(userIds, { title: at ? `Dit bericht gaat ${nlTime(at)} vanzelf online` : `${app ? `${app} heeft een bericht` : "Er staat een bericht"} voor u klaargezet`, body: p.text.slice(0, 160) || "Bekijk het verhaal en geef uw akkoord.", link: `/goedkeuren/bericht/${p.id}`, post: { id: p.id, auto: !!at } }); }
