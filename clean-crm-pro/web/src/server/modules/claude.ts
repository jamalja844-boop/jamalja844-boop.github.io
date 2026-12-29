import { z } from "zod";
import { back, enabled, grant, placeOf, readRequest, resource, revoke } from "../claude/oauth";
import { db } from "../db";
import { bad, Ctx, forbidden, HttpError, notFound, route } from "../http";
import { publish } from "../redis";
import { getSetting } from "../settings";
import { audit } from "../util";
import { type Proposal, settle } from "./ai";

// Claude koppelen: toestemming geven, koppelingen beheren en goedkeuren wat Claude klaarzette.
// Alles hier vraagt een echte aanmelding in het CRM. Een API-sleutel of een token van Claude komt er niet in.
const person = (c: Ctx) => { if (!c.user.sessionId || c.user.via || c.user.apiKey) throw forbidden("Log hiervoor zelf in bij het CRM"); return c.user.id!; }; const mayMoney = (c: Ctx) => c.can("employees.wages") || c.can("quotes.margin"); const isAdmin = (c: Ctx) => c.can("settings.write");
async function check(c: Ctx) { person(c); if (!(await enabled())) throw bad("De koppeling met Claude staat uit. De beheerder kan dit aanzetten bij Instellingen, Claude koppelen."); const u = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } }); if (u.mustChangePw) throw new HttpError(403, "Kies eerst een eigen wachtwoord bij Mijn account"); if ((await getSetting("security")).require2fa && !u.totpEnabled) throw new HttpError(403, "Zet eerst tweestapsverificatie aan bij Mijn account"); return u; }
route("GET", "/claude/authorize", "ai.use", async (c) => { const u = await check(c), r = await readRequest(c.url.searchParams); if (!("ask" in r)) return r; return { programma: r.ask.client.name, plaats: placeOf(r.ask.redirectUri), gebruiker: { name: u.name, email: u.email, role: u.role }, geld: mayMoney(c) }; }, "Verzoek van Claude om te koppelen bekijken");
route("POST", "/claude/authorize", "ai.use", async (c) => {
  await check(c); const b = await c.body(z.object({ verzoek: z.string().max(4000), akkoord: z.boolean(), geld: z.boolean().default(false) })); const r = await readRequest(new URLSearchParams(b.verzoek)); if ("fout" in r) throw bad(r.fout); if ("terug" in r) return { url: r.terug }; const { ask } = r; if (!b.akkoord) return { url: back(ask.redirectUri, { error: "access_denied", error_description: "The user declined", state: ask.state }) };
  return { url: back(ask.redirectUri, { code: await grant(ask, c.user.id!, b.geld && mayMoney(c)), state: ask.state }) };
}, "Claude koppelen of weigeren");
route("GET", "/claude/links", "ai.use", async (c) => {
  const me = person(c), every = isAdmin(c) && c.q("eigen") !== "1"; const l = await db.mcpLink.findMany({ where: { activatedAt: { not: null }, revokedAt: null, ...(!every && { userId: me }), tokens: { some: { kind: "REFRESH", expiresAt: { gt: new Date() } } } }, include: { client: true, user: { select: { name: true } } }, orderBy: { activatedAt: "desc" } });
  return { url: resource(), aan: await enabled(), geld: mayMoney(c), links: l.map((x) => ({ id: x.id, name: x.client.name, place: x.place, money: x.money, user: x.user.name, own: x.userId === me, since: x.activatedAt, lastUsedAt: x.lastUsedAt, lastIp: x.lastIp })) };
}, "Koppelingen met Claude");
const mine = async (c: Ctx, admin: boolean) => { const l = await db.mcpLink.findUnique({ where: { id: c.params.id }, include: { user: { select: { name: true } } } }); if (!l || l.revokedAt || (l.userId !== person(c) && !(admin && isAdmin(c)))) throw notFound("Koppeling niet gevonden"); return l; };
route("PATCH", "/claude/links/:id", "ai.use", async (c) => { const l = await mine(c, false), b = await c.body(z.object({ money: z.boolean() })); if (b.money && !mayMoney(c)) throw forbidden("U heeft zelf geen recht op lonen en winst"); await db.mcpLink.update({ where: { id: l.id }, data: { money: b.money } }); await audit(c.user, "CLAUDE", "claude", l.id, `Lonen en winst ${b.money ? "aangezet" : "uitgezet"} voor een koppeling met Claude`, undefined, c.ip); await publish(["claude"]); return { ok: true }; }, "Lonen en winst aan- of uitzetten voor een koppeling");
route("DELETE", "/claude/links/:id", "ai.use", async (c) => { const l = await mine(c, true); await revoke(l.id, c.user.name); await audit(c.user, "CLAUDE", "claude", l.id, `Koppeling met Claude ingetrokken van ${l.user.name}`, undefined, c.ip); return { ok: true }; }, "Koppeling met Claude intrekken");

const DONE = ["UITGEVOERD", "AFGEWEZEN", "GEZIEN", "VERLOPEN", "ONZEKER"]; const shape = (x: any) => ({ id: x.id, kind: x.kind, tool: x.tool, title: x.title, status: x.status, createdAt: x.createdAt, decidedAt: x.decidedAt, from: x.link?.client?.name ?? "Claude", ...x.data });
route("GET", "/claude/proposals", "ai.use", async (c) => { const userId = person(c), done = c.q("status") === "afgehandeld", one = c.q("voorstel"); const with_ = { link: { include: { client: { select: { name: true } } } } }; const [rows, open, first] = await Promise.all([db.mcpProposal.findMany({ where: { userId, status: { in: done ? DONE : ["OPEN", "BEZIG"] } }, orderBy: done ? { decidedAt: "desc" } : { createdAt: "desc" }, take: 100, include: with_ }), db.mcpProposal.count({ where: { userId, status: "OPEN" } }), one ? db.mcpProposal.findFirst({ where: { id: one, userId }, include: with_ }) : null]); return { rows: rows.map(shape), open, asked: first ? shape(first) : null }; }, "Wat Claude heeft klaargezet");
route("GET", "/claude/proposals/count", "ai.use", async (c) => ({ open: await db.mcpProposal.count({ where: { userId: person(c), status: "OPEN" } }) }), "Aantal voorstellen dat wacht op goedkeuring");
route("POST", "/claude/proposals/:id", "ai.use", async (c) => {
  const userId = person(c), { action } = await c.body(z.object({ action: z.enum(["uitvoeren", "afwijzen", "gebruikt", "gezien"]) })), x = await db.mcpProposal.findFirst({ where: { id: c.params.id, userId } }); if (!x) throw notFound("Dit voorstel is niet gevonden"); if ((action === "gezien") !== (x.kind === "CONCEPT")) throw bad("Dit kan niet bij dit onderdeel");
  // Eerst vastleggen dat het in behandeling is. Twee keer klikken of twee schermen tegelijk voert het zo nooit dubbel uit.
  if (!(await db.mcpProposal.updateMany({ where: { id: x.id, status: "OPEN" }, data: { status: "BEZIG", decidedAt: new Date() } })).count) throw bad("Dit voorstel is al afgehandeld"); const p = (x.data as any).proposal as Proposal | undefined; let link: string | undefined;
  try { if (p) link = await settle(c, p, action as "uitvoeren"); } catch (e) { await db.mcpProposal.updateMany({ where: { id: x.id, status: "BEZIG" }, data: { status: "OPEN", decidedAt: null } }); throw e; }
  const status = action === "afwijzen" ? "AFGEWEZEN" : action === "gezien" ? "GEZIEN" : "UITGEVOERD"; const r = await db.mcpProposal.update({ where: { id: x.id }, data: { status, ...(p && { data: { proposal: p } as any }) } }); if (action !== "gezien") await audit(c.user, "CLAUDE", "claude", x.id, `Voorstel van Claude ${action === "afwijzen" ? "afgewezen" : action === "gebruikt" ? "geopend in het e-mailvenster" : "goedgekeurd en uitgevoerd"}: ${x.title}`, undefined, c.ip); await publish(["claude"]); return { proposal: shape(r), link };
}, "Voorstel van Claude goedkeuren of afwijzen");
