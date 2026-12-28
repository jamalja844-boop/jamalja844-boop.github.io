import { db } from "./db";
import { sha256, randomToken } from "./crypto";
import { ROLE_PERMISSIONS, type Role } from "@/shared/permissions";
import { getSetting } from "./settings";
import type { Actor } from "./http";

export const COOKIE = "cleancrm_session";
const DAYS: Record<string, number> = { web: 14, desktop: 60, mobile: 90 };
export async function createSession(userId: string, kind: string, ip: string, ua: string | null, pending2fa = false) {
  const token = randomToken(32); const k = DAYS[kind] ? kind : "web";
  const s = await db.session.create({ data: { tokenHash: sha256(token), userId, kind: k, ip, userAgent: ua?.slice(0, 250), pending2fa, expiresAt: new Date(Date.now() + (pending2fa ? 10 * 60e3 : DAYS[k] * 864e5)) } });
  return { token, session: s };
}
export function cookieHeader(token: string | null, days = 14) {
  const secure = (process.env.APP_URL ?? "").startsWith("https://") ? "; Secure" : "";
  return `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? days * 86400 : 0}${secure}`;
}
export function readToken(req: Request): { token: string | null; cookie: boolean } {
  const a = req.headers.get("authorization");
  if (a?.startsWith("Bearer ")) return { token: a.slice(7), cookie: false };
  const m = /(?:^|;\s*)cleancrm_session=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  return { token: m?.[1] ?? null, cookie: true };
}
export async function permsFor(role: string): Promise<string[]> {
  if (role === "BEHEERDER") return ["*"];
  const custom = (await getSetting("roles")) as Record<string, string[]>;
  return custom[role] ?? ROLE_PERMISSIONS[role as Role] ?? [];
}
export async function resolveSession(token: string, allowPending = false) {
  const s = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { employee: { select: { id: true } } } } } });
  if (!s || s.expiresAt < new Date() || !s.user.active || (s.pending2fa && !allowPending)) return null;
  if (Date.now() - s.lastUsedAt.getTime() > 5 * 60e3) await db.session.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return s;
}
export async function actorFromRequest(req: Request): Promise<{ actor: Actor | null; cookie: boolean }> {
  const key = req.headers.get("x-api-key");
  if (key) {
    const k = await db.apiKey.findUnique({ where: { keyHash: sha256(key) } });
    if (!k || k.revokedAt) return { actor: null, cookie: false };
    if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60e3) await db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
    return { actor: { id: null, name: `API: ${k.name}`, email: "", role: "API", customerId: null, employeeId: null, perms: k.scopes, apiKey: true }, cookie: false };
  }
  const { token, cookie } = readToken(req);
  if (!token) return { actor: null, cookie };
  const s = await resolveSession(token);
  if (!s) return { actor: null, cookie };
  const u = s.user;
  return { cookie, actor: { id: u.id, name: u.name, email: u.email, role: u.role, customerId: u.customerId, employeeId: u.employee?.id ?? null, perms: await permsFor(u.role), sessionId: s.id } };
}
