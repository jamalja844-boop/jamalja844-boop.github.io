import { db, type Tx } from "./db";
import type { Actor, Ctx } from "./http";
import { publish } from "./redis";
import { pushToUser } from "./push";

export const SYSTEM: Actor = { id: null, name: "Automatisch", email: "", role: "SYSTEEM", customerId: null, employeeId: null, perms: ["*"] };
/** Datum zonder tijd (UTC-middernacht van de lokale datum), zoals PostgreSQL DATE verwacht. */
export const dateOnly = (d: Date = new Date()) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
export const addMonths = (d: Date, n: number) => { const x = new Date(d); const day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate())); return x; };
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const nlDate = (d: Date | string | null | undefined) => d ? new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d)) : "";
export const nlShort = (d: Date | string | null | undefined) => d ? new Intl.DateTimeFormat("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(d)) : "";
export const nlTime = (d: Date | string) => new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }).format(new Date(d));

export async function audit(actor: Actor, action: string, entity: string, entityId: string | null, summary: string, changes?: unknown, ip?: string) {
  await db.auditLog.create({ data: { userId: actor.id, actor: actor.name, action, entity, entityId, summary, changes: changes as any, ip } });
}
export function diff(before: any, after: any): Record<string, { van: unknown; naar: unknown }> {
  const o: any = {};
  for (const k of Object.keys(after ?? {})) {
    if (["updatedAt", "createdAt"].includes(k) || (typeof after[k] === "object" && after[k] !== null && !(after[k] instanceof Date) && !after[k].toNumber)) continue;
    const a = before?.[k]?.toString?.() ?? before?.[k] ?? null, b = after[k]?.toString?.() ?? after[k] ?? null;
    if (a !== b) o[k] = /pass|secret|token|enc/i.test(k) ? { van: "•••", naar: "•••" } : { van: a, naar: b };
  }
  return o;
}
export async function activity(tx: Tx | typeof db, a: Actor, d: { type: string; title: string; body?: string | null; customerId?: string | null; dealId?: string | null; at?: Date; direction?: string; durationSec?: number; meta?: any }) {
  return tx.activity.create({ data: { ...d, userId: a.id, actor: a.name, meta: d.meta ?? {} } });
}
export async function notify(userIds: (string | null | undefined)[], n: { title: string; body?: string; link?: string; type?: string; /** Bericht waar de telefoon knoppen bij toont. */ post?: { id: string; auto: boolean } }) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  await db.notification.createMany({ data: ids.map((userId) => ({ userId, title: n.title, body: n.body, link: n.link, type: n.type ?? "INFO" })) });
  for (const userId of ids) { await publish(["notifications"], { userId, note: { title: n.title, body: n.body, link: n.link } }); void pushToUser(userId, n); }
}
export async function managers() { return (await db.user.findMany({ where: { active: true, role: { in: ["BEHEERDER", "MANAGER"] } }, select: { id: true } })).map((u) => u.id); }
export const appUrl = (p = "") => (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "") + p;
export function range(c: Ctx, def: "month" | "year" | "all" = "month") {
  const now = dateOnly(); const f = c.q("from"), t = c.q("to");
  const from = f ? new Date(f + "T00:00:00Z") : def === "year" ? new Date(Date.UTC(now.getUTCFullYear(), 0, 1)) : def === "all" ? new Date("2000-01-01T00:00:00Z") : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = t ? new Date(t + "T00:00:00Z") : now;
  return { from, to, toEnd: addDays(to, 1) };
}
