// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// Communicatie met de eigen server. In de mobiele app kiest de gebruiker eenmalig het serveradres.
export const isNative = typeof (window as any).Capacitor !== "undefined" && (window as any).Capacitor.isNativePlatform?.();

export function serverUrl(): string {
  const s = localStorage.getItem("clean_server");
  if (s) return s.replace(/\/$/, "");
  return isNative ? "" : "";
}
export function setServerUrl(u: string) {
  localStorage.setItem("clean_server", u.replace(/\/$/, ""));
}

const TOKEN = "clean_token";
export const getToken = () => sessionStorage.getItem(TOKEN) || localStorage.getItem(TOKEN) || "";
export function setToken(t: string, remember = true) {
  sessionStorage.setItem(TOKEN, t);
  if (remember) localStorage.setItem(TOKEN, t);
  else localStorage.removeItem(TOKEN);
}
export function clearToken() {
  sessionStorage.removeItem(TOKEN);
  localStorage.removeItem(TOKEN);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}

function detail(d: any): string {
  if (!d) return "Onbekende fout";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => `${(x.loc || []).slice(-1)[0] ?? ""}: ${x.msg}`).join("; ");
  return JSON.stringify(d);
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any; form?: FormData; headers?: Record<string, string> } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  const tok = getToken();
  if (tok) headers.Authorization = `Bearer ${tok}`;
  let body: any;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let r: Response;
  try {
    r = await fetch(serverUrl() + path, { method: opts.method || (body ? "POST" : "GET"), headers, body });
  } catch {
    throw new ApiError(0, "Geen verbinding met de server");
  }
  if (r.status === 401 && !path.startsWith("/api/auth/")) {
    clearToken();
    window.dispatchEvent(new Event("clean-logout"));
  }
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(r.status, detail((data as any)?.detail ?? data));
  return data as T;
}

/** Bestand ophalen met token en openen of downloaden (PDF, Excel, CSV). */
export async function download(path: string, filename?: string, open = false) {
  const r = await fetch(serverUrl() + path, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = detail((await r.json()).detail); } catch { /* */ }
    throw new ApiError(r.status, msg);
  }
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  if (open && !isNative) {
    window.open(url, "_blank");
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || path.split("/").pop() || "bestand";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function blobUrl(path: string): Promise<string> {
  const r = await fetch(serverUrl() + path, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, "Bestand niet beschikbaar");
  return URL.createObjectURL(await r.blob());
}

/** Realtime: websocket die bij elk event 'onEvent' aanroept en zichzelf herverbindt. */
export function liveSocket(onEvent: (e: any) => void): () => void {
  let ws: WebSocket | null = null;
  let stop = false;
  let timer: any;
  const connect = () => {
    const base = (serverUrl() || location.origin).replace(/^http/, "ws");
    ws = new WebSocket(`${base}/ws?token=${encodeURIComponent(getToken())}`);
    ws.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* */ } };
    ws.onclose = () => { if (!stop) timer = setTimeout(connect, 4000); };
  };
  connect();
  return () => { stop = true; clearTimeout(timer); ws?.close(); };
}
