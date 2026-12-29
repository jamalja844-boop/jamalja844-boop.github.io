import { fetch as xfetch } from "expo/fetch";
/** Verbinding met de server van het bedrijf. */
export class ApiFout extends Error { constructor(public status: number, message: string, public data?: any) { super(message); } /** Geen bereik of geen antwoord: later opnieuw proberen kan zinvol zijn. */ get weg() { return this.status === 0 || this.status >= 502; } }
let server = "", token: string | null = null, bijUit: (() => void) | null = null;
export const verbinding = { zet: (s: string, t: string | null) => { server = s; token = t; }, get server() { return server; }, get token() { return token; }, kop: () => ({ authorization: `Bearer ${token}` }), bijUitloggen: (f: (() => void) | null) => { bijUit = f; } };
export type Vraag = Record<string, string | number | boolean | undefined>;
export async function roep<T = any>(methode: string, pad: string, o: { body?: unknown; q?: Vraag; ref?: string; wacht?: number; server?: string; token?: string | null; signal?: AbortSignal } = {}): Promise<T> {
  const q = Object.entries(o.q ?? {}).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&"), t = o.token === undefined ? token : o.token, form = o.body instanceof FormData;
  const stop = new AbortController(), klok = setTimeout(() => stop.abort(), o.wacht ?? (form ? 90000 : 15000)); o.signal?.addEventListener("abort", () => stop.abort());
  let r: Awaited<ReturnType<typeof xfetch>>, tekst: string;
  try { r = await xfetch(`${o.server ?? server}/api/v1${pad}${q ? `?${q}` : ""}`, { method: methode, signal: stop.signal, credentials: "omit", headers: { accept: "application/json", ...(t && { authorization: `Bearer ${t}` }), ...(o.ref && { "x-ref": o.ref }), ...(o.body !== undefined && !form && { "content-type": "application/json" }) }, body: o.body === undefined ? undefined : form ? (o.body as FormData) : JSON.stringify(o.body) }); tekst = await r.text(); }
  catch { throw new ApiFout(0, "Geen verbinding met de server"); } finally { clearTimeout(klok); }
  let d: any; try { d = tekst ? JSON.parse(tekst) : {}; } catch { throw new ApiFout(r.ok ? 502 : r.status, "De server gaf geen geldig antwoord"); }
  if (!r.ok) { if (r.status === 401 && t && t === token && !pad.startsWith("/auth/2fa")) bijUit?.(); throw new ApiFout(r.status, d.error ?? d.message ?? "Er ging iets mis", d); }
  return d as T;
}
