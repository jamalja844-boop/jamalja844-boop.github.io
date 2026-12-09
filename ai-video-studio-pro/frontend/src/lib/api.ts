// API base: same origin by default; for a static frontend (e.g. GitHub Pages) set VITE_API_URL at build time
// or choose the server on the login screen (stored in localStorage).
export function apiBase(): string {
  return (localStorage.getItem("avs.apiBase") || import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
}

export function setApiBase(url: string) {
  if (url) localStorage.setItem("avs.apiBase", url.replace(/\/$/, ""));
  else localStorage.removeItem("avs.apiBase");
}

export function mediaUrl(path?: string | null): string | undefined {
  return path ? apiBase() + path : undefined;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let token: string | null = localStorage.getItem("avs.token");
export const getToken = () => token;
export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem("avs.token", t);
  else localStorage.removeItem("avs.token");
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(apiBase() + path, { method: opts.method ?? (body ? "POST" : "GET"), headers, body });
  if (res.status === 401 && token) {
    setToken(null);
    window.dispatchEvent(new Event("avs:logout"));
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const d = await res.json();
      msg = typeof d.detail === "string" ? d.detail : Array.isArray(d.detail) ? d.detail.map((x: { msg: string }) => x.msg).join("; ") : msg;
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const fmtUsd = (n: number) => `$${(n ?? 0).toFixed(2)}`;
export const fmtDuration = (s: number) => {
  const t = Math.round(s);
  const m = Math.floor(t / 60);
  const r = t % 60;
  return m ? `${m}:${String(r).padStart(2, "0")} min` : `${r} s`;
};
export const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" }) : "–");
