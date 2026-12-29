import { Redis } from "ioredis";
const url = () => process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const g = globalThis as unknown as { __redis?: Redis; __sub?: Redis; __subs?: Set<(m: RtMessage) => void> };
export const newRedis = () => new Redis(url(), { maxRetriesPerRequest: null });
export function redis(): Redis { return (g.__redis ??= newRedis()); }

export type RtMessage = { topics: string[]; userId?: string; note?: { title: string; body?: string | null; link?: string | null } };
const CH = "cleancrm:rt";
/** Laat alle apparaten weten welke onderdelen gewijzigd zijn. Er gaan nooit gegevens zelf over dit kanaal. */
export async function publish(topics: string[], extra: Omit<RtMessage, "topics"> = {}) { try { await redis().publish(CH, JSON.stringify({ topics, ...extra })); } catch (e) { console.error("realtime", (e as Error).message); } }
export function subscribe(fn: (m: RtMessage) => void): () => void {
  if (!g.__subs) {
    g.__subs = new Set(); g.__sub = newRedis(); void g.__sub.subscribe(CH);
    g.__sub.on("message", (_c, m) => { const p = JSON.parse(m) as RtMessage; g.__subs!.forEach((s) => s(p)); });
  }
  g.__subs.add(fn); return () => { g.__subs!.delete(fn); };
}
/** Vaste-venster-limiet; geeft false als de limiet is overschreden. */
export async function rateLimit(key: string, max: number, seconds: number): Promise<boolean> {
  const k = `rl:${key}`; const r = redis(); const n = await r.incr(k); if (n === 1) await r.expire(k, seconds); return n <= max;
}
/** Geeft een meegetelde poging terug, zodat alleen mislukte pogingen tegen de grens tellen. */
export async function refund(key: string) { const k = `rl:${key}`, r = redis(); if (await r.exists(k)) await r.decr(k); }
export async function withLock<T>(name: string, seconds: number, fn: () => Promise<T>): Promise<T | null> {
  const k = `lock:${name}`; const v = Math.random().toString(36); const r = redis();
  if ((await r.set(k, v, "EX", seconds, "NX")) !== "OK") return null;
  try { return await fn(); } finally { if ((await r.get(k)) === v) await r.del(k); }
}
/** Zoals withLock, maar wacht netjes op zijn beurt in plaats van over te slaan. Voor opdrachten die een gebruiker dubbel kan aantikken. */
export async function inTurn<T>(name: string, seconds: number, fn: () => Promise<T>, maxWait = 30e3): Promise<T> {
  const end = Date.now() + maxWait; for (;;) { let done = false; const r = await withLock(name, seconds, async () => { done = true; return fn(); }); if (done) return r as T; if (Date.now() > end) throw new Error("Een vorige opdracht is nog bezig. Probeer het over een minuut opnieuw"); await new Promise((ok) => setTimeout(ok, 120)); }
}
