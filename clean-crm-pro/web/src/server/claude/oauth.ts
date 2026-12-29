import { createHash, timingSafeEqual } from "node:crypto";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import type { McpClient } from "@/generated/prisma/client";
import { allows } from "@/shared/permissions";
import { permsFor } from "../auth";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import type { Actor } from "../http";
import { publish, rateLimit } from "../redis";
import { getSetting } from "../settings";
import { appUrl, audit, notify, SYSTEM } from "../util";

// Inloggen voor Claude, ChatGPT en Codex op /mcp volgens OAuth 2.1. Dit zijn openbare clients: geen geheim, wel altijd PKCE.
// Tokens staan in een eigen tabel. Een sessie van het CRM werkt daardoor niet op /mcp en een token van een koppeling niet op /api/v1.
export const SCOPE = "crm"; const ACCESS = 30 * 60, REFRESH = 30 * 86400, CODE = 120, RETRY = 30;
/** Alle adressen volgen uit APP_URL. Op een ander domein moet iedereen opnieuw koppelen, de rest werkt vanzelf. */
export const resource = () => appUrl("/mcp"); export const metadataUrl = () => appUrl("/.well-known/oauth-protected-resource/mcp");
/** Vaste terugkeeradressen. ChatGPT gebruikt dit adres omdat de server zich in elk antwoord bekendmaakt (iss, RFC 9207). Het oude adres per koppeling staat bewust niet open: dat kan iedereen aanmaken. */
const CALLBACK: Record<string, string> = { "https://claude.ai/api/mcp/auth_callback": "CLAUDE", "https://chatgpt.com/connector_platform_oauth_redirect": "CHATGPT" };
const sub = { headers: { "cache-control": "no-store", pragma: "no-cache" } }; const fail = (error: string, error_description: string, status = 400) => Response.json({ error, error_description }, { status, ...sub }); const wait = () => Response.json({ error: "temporarily_unavailable", error_description: "Te veel verzoeken. Probeer het over een minuut opnieuw." }, { status: 429, headers: { "retry-after": "60", "cache-control": "no-store" } });

// ── Terugkeeradressen: alleen Claude en ChatGPT zelf, en Claude Code of Codex op de eigen computer ──
const loop = (s: string) => { try { const u = new URL(s); return u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname) && !u.username && !u.password && !u.hash ? u : null; } catch { return null; } };
export const redirectAllowed = (s: string) => Object.hasOwn(CALLBACK, s) || !!loop(s);
/** Een programma op de computer kiest elke keer een andere poort. Al het andere moet precies gelijk zijn aan het aangemelde adres (RFC 8252). */
export function redirectMatches(known: string, asked: string) { if (known === asked) return redirectAllowed(asked); const a = loop(known), b = loop(asked); return !!a && !!b && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search; }
export const placeOf = (redirect: string) => CALLBACK[redirect] ?? "COMPUTER";
/** Naam op het scherm. Op een computer noemt het programma zichzelf; bij de apps volgt de naam uit het vaste adres en is hij dus niet na te bootsen. */
export const appName = (place: string, name: string) => (place === "CLAUDE" ? "Claude" : place === "CHATGPT" ? "ChatGPT" : /codex|chatgpt|openai/i.test(name) ? "Codex" : /claude/i.test(name) ? "Claude Code" : name);

// ── Aanmelden van het programma ──
const label = (v: unknown) => String(v ?? "").replace(/[^\p{L}\p{N} .,()&'_-]/gu, "").trim().slice(0, 60) || "Onbekend programma";
export async function register(req: Request, ip: string): Promise<Response> {
  if (!(await rateLimit(`mcp:aanmelden:${ip}`, 30, 3600)) || !(await rateLimit("mcp:aanmelden", 300, 3600))) return wait(); let b: any; try { b = JSON.parse((await req.text()).slice(0, 20000)); } catch { return fail("invalid_client_metadata", "Geen geldige JSON"); }
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.filter((x: unknown): x is string => typeof x === "string") : []; if (!uris.length || uris.length > 10 || uris.length !== b.redirect_uris.length || !uris.every(redirectAllowed)) return fail("invalid_redirect_uri", "Dit CRM laat alleen Claude en ChatGPT toe, met hun vaste terugkeeradres of localhost");
  const c = await db.mcpClient.create({ data: { id: `ccm-${randomToken(18)}`, kind: "DCR", name: label(b.client_name), redirectUris: uris } });
  return Response.json({ client_id: c.id, client_id_issued_at: Math.floor(+c.createdAt / 1000), client_name: c.name, redirect_uris: c.redirectUris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: `${SCOPE} offline_access` }, { status: 201, ...sub });
}
/** Alleen Claude en ChatGPT mogen zich met een webadres aanmelden (CIMD). Zo haalt de server nooit een adres op dat een vreemde verzint. */
const cimd = (id: string) => { try { const u = new URL(id); return u.protocol === "https:" && ["claude.ai", "claude.com", "chatgpt.com"].includes(u.host) && u.pathname.length > 1 && !u.username && !u.password && !u.hash; } catch { return false; } };
export async function findClient(id: string): Promise<McpClient | string> {
  const c = await db.mcpClient.findUnique({ where: { id } }); if (!id.startsWith("https://")) return c ?? "Deze aanmelding is niet (meer) bekend. Verwijder de koppeling in uw AI-app en voeg hem opnieuw toe."; if (!cimd(id)) return "Alleen Claude en ChatGPT kunnen met dit CRM worden gekoppeld."; if (c && Date.now() - +c.checkedAt < 864e5) return c;
  try { const r = await fetch(id, { redirect: "error", signal: AbortSignal.timeout(6000), headers: { accept: "application/json" } }), t = await r.text(); if (!r.ok || t.length > 65536) throw new Error(`antwoord ${r.status}`); const d = JSON.parse(t); if (d.client_id !== id || !Array.isArray(d.redirect_uris)) throw new Error("onverwachte inhoud"); const redirectUris = d.redirect_uris.filter((x: unknown): x is string => typeof x === "string" && redirectAllowed(x)); const v = { kind: "CIMD", name: label(d.client_name), redirectUris, checkedAt: new Date() }; return await db.mcpClient.upsert({ where: { id }, create: { id, ...v }, update: v });
  } catch (e) { console.error("gegevens van de AI-app ophalen:", (e as Error).message); return c ?? `De server kon de gegevens niet ophalen bij ${new URL(id).host}. Controleer of de server internet heeft en probeer het opnieuw.`; }
}

// ── Toestemming ──
export type Ask = { client: McpClient; redirectUri: string; state: string | null; challenge: string };
export const back = (redirect: string, p: Record<string, string | null>) => { const u = new URL(redirect); for (const [k, v] of Object.entries(p)) if (v !== null) u.searchParams.set(k, v); u.searchParams.set("iss", appUrl()); return u.toString(); };
/** Controleert het verzoek om te koppelen. `fout`: laten zien en niet doorsturen. `terug`: de fout netjes aan het programma teruggeven. */
export async function readRequest(q: URLSearchParams): Promise<{ ask: Ask } | { fout: string } | { terug: string }> {
  for (const k of new Set(q.keys())) if (q.getAll(k).length > 1) return { fout: "Het verzoek klopt niet: een gegeven staat er dubbel in." }; const client = await findClient(q.get("client_id") ?? ""); if (typeof client === "string") return { fout: client }; const redirectUri = q.get("redirect_uri") ?? ""; if (!client.redirectUris.some((r) => redirectMatches(r, redirectUri))) return { fout: "Het terugkeeradres hoort niet bij Claude of ChatGPT. Er is niets gekoppeld." };
  const state = q.get("state"), no = (error: string, error_description: string) => ({ terug: back(redirectUri, { error, error_description, state }) }); if (q.get("response_type") !== "code") return no("unsupported_response_type", "Only response_type=code is supported"); const challenge = q.get("code_challenge") ?? ""; if (q.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(challenge)) return no("invalid_request", "PKCE with S256 is required"); if (q.get("resource") && !same(q.get("resource")!)) return no("invalid_target", "Unknown resource"); const odd = (q.get("scope") ?? "").split(" ").filter((s) => s && s !== SCOPE && s !== "offline_access"); if (odd.length) return no("invalid_scope", "Unknown scope"); return { ask: { client, redirectUri, state, challenge } };
}
const same = (r: string) => { try { return new URL(r).href.replace(/\/$/, "") === new URL(resource()).href; } catch { return false; } };
export async function grant(a: Ask, userId: string, money: boolean) { const code = `ccc_${randomToken(32)}`; await db.mcpLink.create({ data: { userId, clientId: a.client.id, resource: resource(), place: placeOf(a.redirectUri), money, tokens: { create: { kind: "CODE", tokenHash: sha256(code), challenge: a.challenge, redirectUri: a.redirectUri, expiresAt: new Date(Date.now() + CODE * 1000) } } } }); return code; }

// ── Tokens ──
const issue = async (linkId: string) => { const access = `cca_${randomToken(32)}`, refresh = `ccr_${randomToken(32)}`, at = Date.now(); await db.mcpToken.createMany({ data: [{ linkId, kind: "ACCESS", tokenHash: sha256(access), expiresAt: new Date(at + ACCESS * 1000) }, { linkId, kind: "REFRESH", tokenHash: sha256(refresh), expiresAt: new Date(at + REFRESH * 1000) }] }); return Response.json({ access_token: access, token_type: "Bearer", expires_in: ACCESS, refresh_token: refresh, scope: SCOPE }, sub); };
export async function revoke(linkId: string, by: string) { const l = await db.mcpLink.findUnique({ where: { id: linkId } }); if (!l || l.revokedAt) return; await db.$transaction([db.mcpLink.update({ where: { id: linkId }, data: { revokedAt: new Date(), revokedBy: by } }), db.mcpToken.deleteMany({ where: { linkId } })]); await publish(["claude"]); }
/** Alle koppelingen van iemand stoppen, bijvoorbeeld na een nieuw wachtwoord of als het account wordt geblokkeerd. */
export async function revokeAll(userId: string, by: string) { for (const l of await db.mcpLink.findMany({ where: { userId, revokedAt: null }, select: { id: true } })) await revoke(l.id, by); }
const proof = (verifier: string, challenge: string) => { if (!/^[\w.~-]{43,128}$/.test(verifier)) return false; const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url")), b = Buffer.from(challenge); return a.length === b.length && timingSafeEqual(a, b); };
const find = (token: string | null, kind: string) => db.mcpToken.findFirst({ where: { tokenHash: sha256(token ?? ""), kind }, include: { link: { include: { user: true, client: true } } } });
/** Iemand gebruikt een code of token dat al gebruikt was. Dat kan een kopie zijn, dus de koppeling gaat dicht. */
async function stolen(l: { id: string; userId: string; place: string; user: { name: string }; client: { name: string } }, ip: string) { const app = appName(l.place, l.client.name); await revoke(l.id, "beveiliging"); await audit({ ...SYSTEM, id: l.userId, name: l.user.name }, "CLAUDE", "claude", l.id, `Koppeling met ${app} gestopt: een oud token werd opnieuw gebruikt`, undefined, ip); await notify([l.userId], { title: `De koppeling met ${app} is gestopt`, body: `Een oud inlogbewijs werd opnieuw gebruikt. Koppel ${app} opnieuw als u dit zelf was.`, link: "/instellingen?tab=claude" }); }
export async function token(req: Request, ip: string): Promise<Response> {
  if (!(await rateLimit(`mcp:token:${ip}`, 240, 60))) return wait(); if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers.get("content-type") ?? "")) return fail("invalid_request", "Gebruik application/x-www-form-urlencoded", 415); const b = new URLSearchParams((await req.text()).slice(0, 20000)), bad = (d: string) => fail("invalid_grant", d); if (b.get("resource") && !same(b.get("resource")!)) return fail("invalid_target", "Onbekend adres"); const id = b.get("client_id"); if (!id) return fail("invalid_client", "client_id ontbreekt", 401); const type = b.get("grant_type");
  if (type === "authorization_code") {
    const t = await find(b.get("code"), "CODE"); if (!t || t.link.clientId !== id || t.link.revokedAt || !t.link.user.active) return bad("De code is niet geldig"); if (t.usedAt) { await stolen(t.link, ip); return bad("De code is al gebruikt"); } if (t.expiresAt < new Date()) return bad("De code is verlopen"); if (b.get("redirect_uri") !== t.redirectUri) return bad("Het terugkeeradres klopt niet"); if (!proof(b.get("code_verifier") ?? "", t.challenge!)) return bad("De controlecode (PKCE) klopt niet");
    if (!(await db.mcpToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } })).count) return bad("De code is al gebruikt"); await db.mcpLink.update({ where: { id: t.linkId }, data: { activatedAt: new Date() } }); await audit({ ...SYSTEM, id: t.link.userId, name: t.link.user.name }, "CLAUDE", "claude", t.linkId, `${appName(t.link.place, t.link.client.name)} gekoppeld`, { lonen_en_winst: t.link.money, plaats: t.link.place }, ip); await publish(["claude"]); return issue(t.linkId);
  }
  if (type === "refresh_token") {
    const t = await find(b.get("refresh_token"), "REFRESH"); if (!t || t.link.clientId !== id || t.link.revokedAt || t.expiresAt < new Date() || !t.link.user.active) return bad("De koppeling is verlopen of ingetrokken. Koppel opnieuw.");
    // Valt de verbinding weg vlak na het vernieuwen, dan vraagt het programma het nog eens met hetzelfde token. Dat mag kort; daarna is het misbruik.
    if (t.usedAt) { if (Date.now() - +t.usedAt > RETRY * 1000) { await stolen(t.link, ip); return bad("Dit token is al gebruikt. De koppeling is gestopt."); } } else await db.mcpToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } }); return issue(t.linkId);
  }
  return fail("unsupported_grant_type", "Alleen authorization_code en refresh_token");
}
/** Afmelden vanuit de AI-app (RFC 7009). Het antwoord is altijd hetzelfde, zodat niemand kan aftasten welke tokens bestaan. */
export async function signOff(req: Request, ip: string): Promise<Response> { if (!(await rateLimit(`mcp:token:${ip}`, 240, 60))) return wait(); const b = new URLSearchParams((await req.text()).slice(0, 20000)); const t = await db.mcpToken.findUnique({ where: { tokenHash: sha256(b.get("token") ?? "") }, include: { link: { include: { user: true, client: true } } } }); if (t && t.link.clientId === b.get("client_id")) { const app = appName(t.link.place, t.link.client.name); await revoke(t.linkId, app); await audit({ ...SYSTEM, id: t.link.userId, name: t.link.user.name }, "CLAUDE", "claude", t.linkId, `Koppeling beëindigd vanuit ${app}`, undefined, ip); } return new Response(null, { status: 200, ...sub }); }

/** Zoekt bij een token de gebruiker op. De rechten worden bij elke aanroep opnieuw bepaald, dus een gewijzigde rol werkt meteen. */
export async function verifyAccessToken(raw: string): Promise<AuthInfo> {
  const no = (m: string) => new OAuthError(OAuthErrorCode.InvalidToken, m); const t = raw.startsWith("cca_") ? await db.mcpToken.findFirst({ where: { tokenHash: sha256(raw), kind: "ACCESS" }, include: { link: { include: { client: true, user: { include: { employee: { select: { id: true } } } } } } } }) : null; if (!t || t.expiresAt < new Date()) throw no("The access token is invalid or has expired"); const l = t.link, u = l.user; if (l.revokedAt || !u.active || l.resource !== resource()) throw no("The connection has been revoked"); const perms = await permsFor(u.role); if (!allows(perms, "ai.use")) throw no("This user may no longer use AI connections"); const app = appName(l.place, l.client.name);
  const actor: Actor = { id: u.id, name: `${u.name} via ${app}`, email: u.email, role: u.role, customerId: u.customerId, employeeId: u.employee?.id ?? null, perms, via: { kind: "claude", app, linkId: l.id, money: l.money } }; return { token: raw, clientId: l.clientId, scopes: [SCOPE], expiresAt: Math.floor(+t.expiresAt / 1000), resource: new URL(l.resource), extra: { actor, used: l.lastUsedAt } };
}

// ── Vindplaats van de gegevens voor de AI-app ──
export const protectedResource = () => ({ resource: resource(), authorization_servers: [appUrl()], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "CLEAN CRM PRO" });
export const authServer = () => ({ issuer: appUrl(), authorization_endpoint: appUrl("/oauth/authorize"), token_endpoint: appUrl("/oauth/token"), registration_endpoint: appUrl("/oauth/register"), revocation_endpoint: appUrl("/oauth/revoke"), response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code", "refresh_token"], token_endpoint_auth_methods_supported: ["none"], revocation_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"], scopes_supported: [SCOPE, "offline_access"], client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true });
export const enabled = async () => (await getSetting("claude")).enabled;
/** Ruimt verlopen tokens op, en aanmeldingen en koppelingen die nooit zijn afgemaakt. */
export async function cleanLinks() { const now = new Date(), old = (d: number) => new Date(Date.now() - d * 864e5); await db.mcpToken.deleteMany({ where: { expiresAt: { lt: now } } }); await db.mcpLink.deleteMany({ where: { OR: [{ activatedAt: null, createdAt: { lt: old(1) } }, { revokedAt: { lt: old(90) } }, { revokedAt: null, activatedAt: { not: null }, tokens: { none: {} } }] } }); await db.mcpClient.deleteMany({ where: { links: { none: {} }, createdAt: { lt: old(30) } } }); await db.mcpProposal.deleteMany({ where: { status: { not: "OPEN" }, decidedAt: { lt: old(90) } } }); await db.mcpProposal.updateMany({ where: { status: "BEZIG", decidedAt: { lt: new Date(Date.now() - 36e5) } }, data: { status: "ONZEKER" } }); await db.mcpProposal.updateMany({ where: { status: "OPEN", createdAt: { lt: old(30) } }, data: { status: "VERLOPEN", decidedAt: now } }); }
