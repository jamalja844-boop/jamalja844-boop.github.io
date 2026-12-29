export class ApiError extends Error { constructor(public status: number, message: string, public data: any = {}) { super(message); } get fields(): Record<string, string> { return this.data?.fields ?? {}; } }
export type Q = Record<string, string | number | boolean | null | undefined>;
export const qs = (q?: Q) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(q ?? {})) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ""; };
export async function api<T = any>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const form = body instanceof FormData; let r: Response;
  try { r = await fetch("/api/v1" + path, { method, signal, credentials: "same-origin", headers: body !== undefined && !form ? { "content-type": "application/json" } : undefined, body: form ? body : body !== undefined ? JSON.stringify(body) : undefined }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ApiError(0, "Geen verbinding met de server. Controleer uw internetverbinding."); }
  const j = r.headers.get("content-type")?.includes("json") ? await r.json() : null; if (!r.ok) throw new ApiError(r.status, j?.error ?? `Er ging iets mis (${r.status}).`, j); return j as T;
}
export const get = <T = any>(p: string, q?: Q, s?: AbortSignal) => api<T>("GET", p + qs(q), undefined, s), post = <T = any>(p: string, b: unknown = {}) => api<T>("POST", p, b), patch = <T = any>(p: string, b: unknown) => api<T>("PATCH", p, b), put = <T = any>(p: string, b: unknown) => api<T>("PUT", p, b), del = <T = any>(p: string) => api<T>("DELETE", p);
/** Haalt een bestand op, met de naam die de server eraan geeft. */
export async function fetchFile(path: string, q?: Q): Promise<File> { let r: Response; try { r = await fetch("/api/v1" + path + qs(q), { credentials: "same-origin" }); } catch { throw new ApiError(0, "Geen verbinding met de server. Controleer uw internetverbinding."); } if (!r.ok) { const j = await r.json().catch(() => null); throw new ApiError(r.status, j?.error ?? "Downloaden is mislukt."); } const cd = r.headers.get("content-disposition") ?? "", n = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1] ?? /filename="?([^";]+)/.exec(cd)?.[1] ?? "bestand"; const b = await r.blob(); return new File([b], decodeURIComponent(n), { type: b.type }); }
/** Bestand downloaden; fouten worden als melding getoond in plaats van als leeg tabblad. */
export async function download(path: string, q?: Q) { saveAs(await fetchFile(path, q)); }
export function saveAs(f: File) { const u = URL.createObjectURL(f); const a = document.createElement("a"); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2e4); }
/** Een unieke code voor één opdracht, zodat de server een herhaling herkent. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
