import { lookup as resolve } from "node:dns";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { bad } from "../http";

export const UA = "CleanCRMPro-Websiteanalyse/1.0";
const priv = (ip: string) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/.test(ip) || /^(::1?$|f[cd]|fe[89ab]|ff|::ffff:|64:ff9b:|2002:|100::)/i.test(ip);
const local = () => process.env.ALLOW_LOCAL_SITE === "1", proxied = () => !local() && !!(process.env.HTTPS_PROXY || process.env.https_proxy);
/** Kijkt ook op het moment van verbinden naar het adres. Een naam die na de eerste controle naar een intern adres verwijst, komt er zo niet door. */
export const guard = ((h: string, o: any, cb: (...a: any[]) => void) => resolve(h, { ...o, all: true }, (e: Error | null, l: any) => { if (e) return cb(e); if (!local() && l.some((x: any) => priv(x.address))) return cb(Object.assign(new Error("intern adres"), { code: "EINTERN" })); if (o.all) cb(null, l); else cb(null, l[0].address, l[0].family); })) as unknown as typeof resolve;
/** Alleen openbare webadressen: zo kan niemand via de analyse bij interne systemen op de server komen. */
export async function assertPublic(u: URL) {
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw bad("Vul een gewoon webadres in, bijvoorbeeld https://www.uwbedrijf.nl"); if (local()) return;
  if (u.port && !["80", "443"].includes(u.port)) throw bad("Dit webadres kan niet worden onderzocht"); const h = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.(local|internal|lan))$/i.test(h)) throw bad("Dit webadres kan niet worden onderzocht"); let ips: string[]; try { ips = isIP(h) ? [h] : (await lookup(h, { all: true })).map((x) => x.address); } catch { if (proxied()) return; throw bad(`De website ${h} is niet gevonden. Controleer het adres.`); }
  if (ips.some(priv)) throw bad("Dit webadres kan niet worden onderzocht");
}
type Reply = { status: number; head: (n: string) => string | null; body: AsyncIterable<Uint8Array> | null; stop: () => void };
async function send(u: URL, headers: Record<string, string>, signal: AbortSignal): Promise<Reply> {
  if (proxied()) { const r = await fetch(u, { redirect: "manual", signal, headers }); return { status: r.status, head: (n) => r.headers.get(n), body: r.body as any, stop: () => void r.body?.cancel().catch(() => {}) }; }
  return new Promise((ok, no) => { const q = (u.protocol === "https:" ? https : http).request(u, { headers: { ...headers, "accept-encoding": "identity" }, signal, lookup: guard }, (r) => { const enc = r.headers["content-encoding"], z = enc === "gzip" ? createGunzip() : enc === "br" ? createBrotliDecompress() : enc === "deflate" ? createInflate() : null; const body: Readable = z ? r.pipe(z) : r; if (z) r.on("error", (e) => z.destroy(e)); ok({ status: r.statusCode ?? 0, head: (n) => { const v = r.headers[n]; return Array.isArray(v) ? v[0] : v ?? null; }, body, stop: () => { r.destroy(); } }); }); q.on("error", no); q.end(); });
}
export type Got = { url: string; status: number; type: string; buf: Buffer };
/** Haalt een openbare pagina of afbeelding op, met een maximum aan omleidingen, tijd en grootte. */
export async function get(url: string, o: { max?: number; accept?: string; timeout?: number; https?: boolean } = {}): Promise<Got> {
  let u = new URL(url); const max = o.max ?? 4e6;
  for (let i = 0; i < 6; i++) {
    if (o.https && u.protocol !== "https:" && !local()) throw bad("Gebruik een link die met https:// begint"); await assertPublic(u); const signal = AbortSignal.timeout(o.timeout ?? 20000), late = () => bad(`${u.hostname} reageert niet op tijd`); let r: Reply; try { r = await send(u, { "user-agent": UA, accept: o.accept ?? "text/html,application/xhtml+xml,*/*;q=0.5", "accept-language": "nl-NL,nl;q=0.9" }, signal); } catch (e) { if ((e as any).code === "EINTERN") throw bad("Dit webadres kan niet worden onderzocht"); throw signal.aborted ? late() : bad(`${u.hostname} is niet bereikbaar`); }
    const loc = r.head("location"); if (r.status >= 300 && r.status < 400 && loc) { r.stop(); u = new URL(loc, u); continue; }
    if (Number(r.head("content-length") ?? 0) > max) { r.stop(); throw bad("Het bestand is te groot"); } const parts: Uint8Array[] = []; let n = 0;
    try { for await (const v of r.body ?? []) { n += v.length; if (n > max) break; parts.push(v); } } catch { throw signal.aborted ? late() : bad(`De verbinding met ${u.hostname} werd verbroken`); } if (n > max) { r.stop(); throw bad("Het bestand is te groot"); }
    return { url: u.href, status: r.status, type: r.head("content-type") ?? "", buf: Buffer.concat(parts) };
  }
  throw bad("De website stuurt steeds door naar een ander adres");
}
