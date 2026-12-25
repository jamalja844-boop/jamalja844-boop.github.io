"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export const TOKEN_KEY = "cleanoffice_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

/** Na het inloggen terug naar het medewerkersportaal, ook met de QR-code uit de poster. */
export const loginUrl = () => (location.pathname === "/mijn-werk" ? `/login?next=${encodeURIComponent("/mijn-werk" + location.search)}` : "/login");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = any>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers as Record<string, string>) };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let body = opts.body;
  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  const res = await fetch(`/api${path}`, { ...opts, headers, body });
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    if (!location.pathname.startsWith("/login")) location.href = loginUrl();
    throw new ApiError(401, "Niet ingelogd");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const d = await res.json();
      msg = typeof d.detail === "string" ? d.detail : JSON.stringify(d.detail);
    } catch {}
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get("content-type") || "";
  return (ct.includes("application/json") ? res.json() : (res.blob() as any)) as Promise<T>;
}

export function useApi<T = any>(path: string | null, pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      if (mounted.current) {
        setData(d);
        setError(null);
      }
    } catch (e: any) {
      if (mounted.current) setError(e.message);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    mounted.current = true;
    load();
    if (pollMs) {
      const id = setInterval(load, pollMs);
      return () => {
        mounted.current = false;
        clearInterval(id);
      };
    }
    return () => {
      mounted.current = false;
    };
  }, [load, pollMs]);
  return { data, error, loading, reload: load, setData };
}

export async function download(path: string, filename: string | ((b: Blob) => string), json?: unknown) {
  const blob = await api<Blob>(path, json ? { method: "POST", json } : {});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = typeof filename === "string" ? filename : filename(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const eur = (v: number | null | undefined) =>
  v == null ? "–" : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(v);
export const num = (v: number | null | undefined, d = 1) =>
  v == null ? "–" : new Intl.NumberFormat("nl-NL", { maximumFractionDigits: d }).format(v);
export const dt = (s?: string | null) =>
  s ? new Date(s).toLocaleString("nl-NL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–";
export const d = (s?: string | null) => (s ? new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("nl-NL") : "–");

export function iso(date: Date) {
  const z = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
/** ISO-weeknummer: de week van de donderdag */
export function weekNr(date: Date) {
  const x = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  return Math.ceil(((x.getTime() - Date.UTC(x.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

export function weekStart(date = new Date()) {
  const x = new Date(date);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  x.setHours(12, 0, 0, 0);
  return x;
}
export function addDays(date: Date, n: number) {
  const x = new Date(date);
  x.setDate(x.getDate() + n);
  return x;
}
export const DAGEN = ["ma", "di", "wo", "do", "vr", "za", "zo"];
