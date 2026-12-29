import { createHash } from "node:crypto";
import type { SocialAccount, SocialPost, SocialTarget } from "@/generated/prisma/client";
import { aiMislead } from "@/shared/honest";
import { fullText, postIssues, type Issue } from "@/shared/social";
import { ChannelError } from "../ads/channel";
import { brand } from "../ads/campaign";
import type { Profile } from "../ads/site";
import { db } from "../db";
import { bad, notFound, type Actor, why } from "../http";
import { publish, withLock } from "../redis";
import { audit, managers, nlTime, notify, SYSTEM } from "../util";
import { closeDrafts } from "../claude/keep";
import { autoStop } from "./auto";
import { claims } from "./content";
import { mediaOf, publicReady } from "./media";
import { metaSocial } from "./meta";
import { metricoolSocial } from "./metricool";
import type { Adapter } from "./types";

export const adapter = (a: Pick<SocialAccount, "via">): Adapter => (a.via === "META" ? metaSocial : metricoolSocial);
export type FullPost = SocialPost & { video?: { path: string | null } | null; targets: (SocialTarget & { account: SocialAccount })[] };
const INC = { video: { select: { path: true } }, targets: { include: { account: true }, orderBy: { createdAt: "asc" as const } } };
export async function loadPost(id: string): Promise<FullPost> { const p = await db.socialPost.findUnique({ where: { id }, include: INC }); if (!p) throw notFound("Dit bericht bestaat niet meer"); return p; }
/** Vingerafdruk van alles wat zichtbaar wordt. Na goedkeuring mag daar niets meer aan veranderen. Het tijdstip valt er bewust buiten. */
export const postHash = (p: FullPost) => createHash("sha256").update(JSON.stringify([p.text, p.hashtags, p.link, p.title, p.format, p.ratio, p.assetIds, p.videoId, p.design, p.targets.map((t) => t.accountId).sort(), ...(p.video ? [p.video.path] : [])])).digest("hex");
/** Volledige controle: regels van de netwerken, gebruiksrechten, beloftes en bereikbaarheid van de beelden. */
export async function checkPost(p: FullPost): Promise<Issue[]> {
  const m = await mediaOf(p); const out = postIssues(p, p.targets.map((t) => t.account.network), m.info); const no = (text: string) => out.push({ level: "fout", text });
  if (m.missing) no("Een gekozen foto of video bestaat niet meer. Kies een andere."); if (m.rights.length) no(m.rights.length === 1 ? `Bevestig eerst dat u “${m.rights[0].alt || m.rights[0].name}” mag gebruiken` : `Bevestig eerst de gebruiksrechten van ${m.rights.length} beelden`); if (p.videoId && !m.video?.path) no("De video is nog niet klaar"); else if (p.videoId && !m.video?.approvedAt) no("Keur eerst de video goed in de videostudio");
  const prof = ((await brand())?.profile ?? {}) as Profile, d = p.design as any; for (const c of claims([p.text, p.title, d?.overlay, d?.sub].filter(Boolean).join("\n"), prof, p.link ?? "")) out.push({ level: "let op", text: c }); const open = p.assetIds.length ? [...m.photos, ...(m.clip ? [m.clip] : [])] : [], sad = open.find((a) => a.people === "ZONDER"); if (sad) no(`Op “${sad.alt || sad.name}” staan mensen zonder vastgelegde toestemming. Kies ander beeld.`); const fake = open.filter((a) => a.rights === "AI"), wrong = fake.length ? aiMislead([p.text, p.title, d?.overlay, d?.sub].filter(Boolean).join("\n"), fake.some((a) => a.people !== "GEEN")) : p.videoId && m.ai && m.aiPicture ? aiMislead([p.text, p.title].filter(Boolean).join("\n")) : null; if (wrong) no(wrong);
  const off = p.targets.filter((t) => !t.account.enabled || !t.account.present); if (off.length) no(`${off.map((t) => t.account.name).join(", ")} staat uit of is niet meer gekoppeld`);
  const ids = p.targets.map((t) => { const x = t.account.meta as any; return t.account.network === "FACEBOOK" ? `f${x.pageId || t.accountId}` : t.account.network === "INSTAGRAM" ? `i${(t.account.via === "META" ? t.account.externalId : x.igId) || t.accountId}` : t.accountId; }); if (new Set(ids).size < ids.length) no("Hetzelfde kanaal is twee keer gekozen (rechtstreeks en via Metricool). Kies er één.");
  if (m.info.kind !== "GEEN" && !publicReady() && p.targets.some((t) => t.account.via === "METRICOOL" || (t.account.network === "INSTAGRAM" && m.info.kind === "FOTO") || (t.account.network === "FACEBOOK" && m.info.kind === "FOTO"))) no("De netwerken halen beelden op via internet. Dat kan zodra het CRM op uw VPS draait met een eigen webadres."); return out;
}
/** Goedkeuren legt vast wat er geplaatst mag worden, door wie en wanneer. Daarna plaatst het CRM op het gekozen moment. */
export async function approvePost(id: string, when: Date | null, actor: Actor, ip?: string) {
  const p = await loadPost(id); if (!["CONCEPT", "GOEDGEKEURD", "GEPLAND"].includes(p.status)) throw bad("Dit bericht is al geplaatst of wordt nu geplaatst"); const e = (await checkPost(p)).filter((x) => x.level === "fout"); if (e.length) throw bad(e[0].text, { issues: e }); if (when && +when < Date.now() - 60e3) throw bad("Kies een moment in de toekomst");
  await db.socialPost.update({ where: { id }, data: { status: when ? "GEPLAND" : "GOEDGEKEURD", scheduledAt: when, approvedHash: postHash(p), approvedAt: new Date(), approvedBy: actor.name, error: null, auto: false, autoAt: null, rejectedAt: null, rejectedBy: null, rejectNote: null } }); await db.socialTarget.updateMany({ where: { postId: id, status: { not: "GEPLAATST" } }, data: { status: "WACHT", step: {}, attempts: 0, nextAt: null, error: null } }); await audit(actor, "GOEDGEKEURD", "social", id, when ? `Bericht goedgekeurd en ingepland voor ${nlTime(when)}` : "Bericht goedgekeurd", { kanalen: p.targets.map((t) => t.account.name) }, ip); await closeDrafts(id, "UITGEVOERD"); await publish(["social"]);
}
/** Terug naar concept. Elke eerdere goedkeuring en automatische planning vervalt. */
export const OPEN_AGAIN = { status: "CONCEPT", approvedHash: null, approvedAt: null, approvedBy: null, auto: false, autoAt: null };
const LATE = 3 * 36e5, MAX = 4;
/** Zet het bericht door op alle kanalen. Mislukt één kanaal, dan gaan de andere gewoon door. */
export async function runPost(id: string, budget = 0): Promise<void> {
  await withLock(`social:${id}`, 900, async () => {
    const until = Date.now() + budget; let p = await loadPost(id); if (!["GEPLAND", "BEZIG"].includes(p.status)) return; const fresh = p.status === "GEPLAND";
    if (p.approvedHash !== postHash(p)) { await db.socialPost.update({ where: { id }, data: { ...OPEN_AGAIN, error: "Het bericht is na de goedkeuring gewijzigd. Keur het opnieuw goed." } }); await publish(["social"]); return; }
    if (fresh && p.auto) { if (p.autoAt && +p.autoAt > Date.now()) return; const stop = await autoStop(p); if (stop) { await db.socialPost.update({ where: { id }, data: { ...OPEN_AGAIN, error: `Niet automatisch geplaatst: ${stop}` } }); await tell(p, "Een bericht wacht toch op uw goedkeuring"); await publish(["social"]); return; } }
    if (fresh && p.scheduledAt && Date.now() - +p.scheduledAt > LATE) { await db.socialPost.update({ where: { id }, data: { status: "FOUT", error: `Het bericht stond klaar voor ${nlTime(p.scheduledAt)}, maar de server was toen niet actief. Kies een nieuw moment.` } }); await tell(p, "Een bericht is niet op tijd geplaatst"); await publish(["social"]); return; }
    if (fresh) { const e = (await checkPost(p)).filter((x) => x.level === "fout"); if (e.length) { await db.socialPost.update({ where: { id }, data: { status: "FOUT", error: e[0].text } }); await tell(p, "Een ingepland bericht kon niet worden geplaatst"); await publish(["social"]); return; } await db.socialPost.update({ where: { id }, data: { status: "BEZIG", error: null } }); await publish(["social"]); }
    const media = await mediaOf(p);
    for (;;) {
      const open = p.targets.filter((t) => ["WACHT", "BEZIG"].includes(t.status)); const now = open.filter((t) => !t.nextAt || +t.nextAt <= Date.now()); if (!open.length) break;
      if (!now.length) { const w = Math.min(...open.map((t) => +t.nextAt!)) - Date.now(); if (Date.now() + w > until) break; await new Promise((f) => setTimeout(f, Math.max(500, w))); p = await loadPost(id); continue; }
      for (const t of now) await oneStep(p, t, media); p = await loadPost(id);
    }
    const st = p.targets.map((t) => t.status); if (st.some((s) => ["WACHT", "BEZIG"].includes(s))) return; const good = st.filter((s) => s === "GEPLAATST").length; const status = good === st.length ? "GEPUBLICEERD" : good ? "DEELS" : "FOUT"; const wrong = p.targets.filter((t) => t.status !== "GEPLAATST");
    await db.socialPost.update({ where: { id }, data: { status, publishedAt: good ? p.publishedAt ?? new Date() : null, error: wrong.map((t) => `${t.account.name}: ${t.error}`).join("\n") || null } }); await audit(SYSTEM, good ? "GEPLAATST" : "FOUT", "social", id, good === st.length ? "Bericht geplaatst op alle kanalen" : good ? "Bericht op een deel van de kanalen geplaatst" : "Bericht niet geplaatst", wrong.length ? { fouten: wrong.map((t) => `${t.account.name}: ${t.error}`) } : undefined); if (wrong.length) await tell(p, good ? "Een bericht is niet op alle kanalen geplaatst" : "Een bericht is niet geplaatst"); await publish(["social"]);
  });
}
async function oneStep(p: FullPost, t: FullPost["targets"][number], media: Awaited<ReturnType<typeof mediaOf>>) {
  const upd = (data: any) => db.socialTarget.update({ where: { id: t.id }, data }); const job = { post: p, target: t, account: t.account, text: fullText(p, t.account.network), media, step: (t.step ?? {}) as any, save: async (s: any) => { job.step = s; await upd({ step: s, status: "BEZIG" }); } };
  // Was de vorige poging al verstuurd zonder dat er een antwoord kwam, dan nooit blind opnieuw plaatsen.
  if (job.step.sent && !job.step.id && !job.step.finished) { await upd({ status: "ONZEKER", error: "Het bericht is verstuurd, maar er kwam geen bevestiging. Kijk op het kanaal of het er staat." }); return; }
  let r: Awaited<ReturnType<ReturnType<typeof adapter>["publish"]>>; try { r = await adapter(t.account).publish(job); }
  catch (e) {
    const x = e instanceof ChannelError ? e : new ChannelError(why(e), "intern"); const unknown = !!job.step.sent && !job.step.id && !job.step.finished && x.retry && !x.code; if (unknown) return void (await upd({ status: "ONZEKER", error: `${x.message}. Kijk op het kanaal of het bericht er staat.` }));
    const step = { ...job.step }; delete step.sent; const n = t.attempts + 1; if (x.retry && n < MAX) await upd({ status: "BEZIG", step, attempts: n, nextAt: new Date(Date.now() + 2 ** n * 60e3), error: x.message }); else await upd({ status: "FOUT", step: {}, attempts: n, nextAt: null, error: x.message }); return;
  }
  if (!("done" in r)) return void (await upd({ status: "BEZIG", nextAt: new Date(Date.now() + r.wait * 1000) }));
  // Het bericht staat er. Lukt het vastleggen niet, dan mag het nooit nog een keer worden geplaatst.
  await upd({ status: "GEPLAATST", externalId: r.done.id, url: r.done.url ?? null, format: p.format, text: p.text, publishedAt: new Date(), error: null, nextAt: null, step: {} }).catch(async (e) => { why(e); await upd({ status: "ONZEKER", nextAt: null, error: "Het bericht is geplaatst, maar het CRM kon het niet vastleggen. Kijk op het kanaal of het er staat." }); });
}
const tell = async (p: SocialPost, title: string) => notify(await managers(), { title, body: p.text.slice(0, 120), link: `/marketing/social/${p.id}` });
/** Draait elke minuut: plaatst wat aan de beurt is en rondt af wat nog bezig was. */
export async function socialJob() { const l = await db.socialPost.findMany({ where: { OR: [{ status: "GEPLAND", scheduledAt: { lte: new Date() } }, { status: "BEZIG" }] }, select: { id: true }, orderBy: { scheduledAt: "asc" }, take: 25 }); for (const x of l) await runPost(x.id).catch((e) => console.error("social", x.id, (e as Error).message)); return l.length; }
