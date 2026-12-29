import "./modules";
import { actorFromRequest } from "./auth";
import { Ctx, errorResponse, HttpError, json, match } from "./http";
import { appUrl } from "./util";
import { rateLimit, redis } from "./redis";

export const clientIp = (r: Request) => (r.headers.get("x-real-ip") ?? r.headers.get("x-forwarded-for")?.split(",").at(-1) ?? "lokaal").trim().slice(0, 60);
/** Alleen de eigen webapp, de desktop-app (zelfde adres) en apps met een token mogen wijzigingen versturen. */
function originOk(req: Request) {
  const o = req.headers.get("origin"); if (!o) return req.headers.get("sec-fetch-site") !== "cross-site";
  try { const h = new URL(o).host; return h === new URL(appUrl()).host || h === req.headers.get("host"); } catch { return false; }
}
/**
 * Een telefoon met slecht bereik weet soms niet of een verzoek is aangekomen en stuurt het nog eens.
 * Met hetzelfde kenmerk wordt het maar één keer uitgevoerd; daarna volgt hetzelfde antwoord.
 */
async function eenmaal(ref: string, f: () => Promise<Response>): Promise<Response> {
  if (!/^[\w:-]{12,90}$/.test(ref)) throw new HttpError(400, "Ongeldig kenmerk"); const k = `ref:${ref}`, r = redis(), was = await r.get(k); if (was === "bezig" || (!was && (await r.set(k, "bezig", "EX", 90, "NX")) !== "OK")) throw new HttpError(409, "Dit verzoek wordt al verwerkt", { bezig: true }); if (was) return new Response(was, { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-herhaald": "1" } });
  try { const out = await f(), t = out.ok ? await out.clone().text() : ""; if (out.ok && t.length < 65536) await r.set(k, t || "{}", "EX", 7 * 86400); else await r.del(k); return out; } catch (e) { await r.del(k).catch(() => {}); throw e; }
}
export async function dispatch(req: Request): Promise<Response> {
  const url = new URL(req.url); const path = url.pathname.replace(/^\/api\/v1/, "").replace(/\/$/, "") || "/"; const ip = clientIp(req);
  try {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    const m = match(req.method, path); if (!m) throw new HttpError(404, "Onbekend adres");
    if (Number(req.headers.get("content-length") ?? 0) > 60e6) throw new HttpError(413, "Het bestand is te groot (maximaal 50 MB)");
    const { actor, cookie } = await actorFromRequest(req);
    if (cookie && req.method !== "GET" && !originOk(req)) throw new HttpError(403, "Verzoek geweigerd: onbekende herkomst");
    if (actor?.apiKey && !(await rateLimit(`api:${actor.name}`, 600, 60))) throw new HttpError(429, "Te veel verzoeken");
    const c = new Ctx(req, m.params, url, actor, ip);
    if (m.r.perm !== "public") { void c.user; if (m.r.perm !== "auth") c.need(m.r.perm); }
    const ref = req.method === "POST" && actor?.id ? req.headers.get("x-ref") : null; if (ref) return await eenmaal(`${actor!.id}:${ref}`, async () => { const out = await m.r.handler(c); return out instanceof Response ? out : json(out); });
    const out = await m.r.handler(c); return out instanceof Response ? out : json(out);
  } catch (e) { return errorResponse(e); }
}
