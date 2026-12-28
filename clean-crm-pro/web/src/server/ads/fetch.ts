import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { bad } from "../http";

export const UA = "CleanCRMPro-Websiteanalyse/1.0";
const priv = (ip: string) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/.test(ip) || /^(::1?$|f[cd]|fe80|::ffff:)/i.test(ip);
/** Alleen openbare webadressen: zo kan niemand via de analyse bij interne systemen op de server komen. */
export async function assertPublic(u: URL) {
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw bad("Vul een gewoon webadres in, bijvoorbeeld https://www.uwbedrijf.nl"); if (process.env.ALLOW_LOCAL_SITE === "1") return;
  if (u.port && !["80", "443"].includes(u.port)) throw bad("Dit webadres kan niet worden onderzocht"); const h = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.(local|internal|lan))$/i.test(h)) throw bad("Dit webadres kan niet worden onderzocht"); let ips: string[]; try { ips = isIP(h) ? [h] : (await lookup(h, { all: true })).map((x) => x.address); } catch { if (process.env.HTTPS_PROXY || process.env.https_proxy) return; throw bad(`De website ${h} is niet gevonden. Controleer het adres.`); }
  if (ips.some(priv)) throw bad("Dit webadres kan niet worden onderzocht");
}
export type Got = { url: string; status: number; type: string; buf: Buffer };
/** Haalt een openbare pagina of afbeelding op, met een maximum aan omleidingen, tijd en grootte. */
export async function get(url: string, o: { max?: number; accept?: string; timeout?: number } = {}): Promise<Got> {
  let u = new URL(url); const max = o.max ?? 4e6;
  for (let i = 0; i < 6; i++) {
    await assertPublic(u); let r: Response; try { r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(o.timeout ?? 20000), headers: { "user-agent": UA, accept: o.accept ?? "text/html,application/xhtml+xml,*/*;q=0.5", "accept-language": "nl-NL,nl;q=0.9" } }); } catch (e) { throw bad((e as Error).name === "TimeoutError" ? `${u.hostname} reageert niet op tijd` : `${u.hostname} is niet bereikbaar`); }
    const loc = r.headers.get("location"); if (r.status >= 300 && r.status < 400 && loc) { await r.body?.cancel(); u = new URL(loc, u); continue; }
    if (Number(r.headers.get("content-length") ?? 0) > max) { await r.body?.cancel(); throw bad("Het bestand is te groot"); } const parts: Uint8Array[] = []; let n = 0; const rd = r.body?.getReader();
    if (rd) for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { await rd.cancel(); throw bad("Het bestand is te groot"); } parts.push(value); }
    return { url: u.href, status: r.status, type: r.headers.get("content-type") ?? "", buf: Buffer.concat(parts) };
  }
  throw bad("De website stuurt steeds door naar een ander adres");
}
