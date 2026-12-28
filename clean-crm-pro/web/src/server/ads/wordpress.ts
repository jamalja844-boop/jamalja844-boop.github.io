import { getSecret, getSetting } from "../settings";
import { bad } from "../http";
import { db } from "../db";
import { UA } from "./fetch";

/** Koppeling met de eigen website via de officiële WordPress-REST API: aanmelden met een toepassingswachtwoord, publiceren via de plugin CLEAN CRM Connect. */
export async function wpConfig() { const s = await getSetting("wordpress"); const secret = await getSecret("wordpress"); return { url: s.url.replace(/\/+$/, ""), user: s.user, secret, ready: !!(s.url && s.user && secret) }; }
export async function wp<T = any>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown, o: { raw?: { buf: Buffer; mime: string; name: string } } = {}): Promise<T> {
  const c = await wpConfig(); if (!c.ready) throw bad("Koppel eerst uw website bij Koppelingen"); if (!c.url.startsWith("https://") && process.env.ALLOW_LOCAL_SITE !== "1") throw bad("De website moet een beveiligd adres met https:// hebben");
  const headers: Record<string, string> = { "user-agent": UA, accept: "application/json", authorization: `Basic ${Buffer.from(`${c.user}:${c.secret}`).toString("base64")}` }; let data: any; if (o.raw) { headers["content-type"] = o.raw.mime; headers["content-disposition"] = `attachment; filename="${o.raw.name.replace(/[^\w.-]/g, "-")}"`; data = new Uint8Array(o.raw.buf); } else if (body) { headers["content-type"] = "application/json"; data = JSON.stringify(body); }
  let r: Response; try { r = await fetch(`${c.url}/wp-json/${path}`, { method, headers, body: data, redirect: "error", signal: AbortSignal.timeout(30000) }); } catch (e) { throw bad((e as Error).name === "TimeoutError" ? "Uw website reageert niet op tijd" : "Uw website is niet bereikbaar. Controleer het adres, met of zonder www."); }
  const j: any = await r.json().catch(() => null); if (r.ok) return j; const code = j?.code ?? ""; if (r.status === 401 || /incorrect_password|invalid_username/.test(code)) throw bad("De gebruikersnaam of het toepassingswachtwoord klopt niet, of toepassingswachtwoorden staan uit op uw website"); if (code === "rest_no_route") throw bad("De plugin CLEAN CRM Connect staat nog niet aan op uw website"); if (r.status === 403) throw bad("Deze WordPress-gebruiker mag geen pagina's publiceren. Gebruik een beheerder of redacteur."); throw bad(`Uw website gaf een fout: ${String(j?.message ?? r.status).replace(/<[^>]+>/g, "").slice(0, 200)}`);
}
export type WpStatus = { ok: boolean; error?: string; plugin?: string; site?: string; crm?: boolean; seo?: string | null; consent?: string | null; tracking?: Record<string, boolean> };
export async function wpStatus(log = false): Promise<WpStatus> {
  let r: WpStatus; try { const s = await wp<any>("GET", "clean-crm/v1/status"); r = { ok: true, plugin: s.version, site: s.site, crm: !!s.crm, seo: s.seo ?? null, consent: s.consent ?? null, tracking: s.tracking ?? {} }; } catch (e) { r = { ok: false, error: (e as Error).message }; }
  if (log) await db.syncLog.create({ data: { integration: "wordpress", ok: r.ok, message: r.ok ? `Verbonden met ${r.site}` : r.error! } }); return r;
}
