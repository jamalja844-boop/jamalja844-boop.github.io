import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { allows } from "@/shared/permissions";
import { claudeMayUse, type Via } from "./claude/policy";
z.config(z.locales.nl());

export class HttpError extends Error { constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); } }
export const bad = (m: string, extra?: Record<string, unknown>) => new HttpError(400, m, extra);
export const notFound = (m = "Niet gevonden") => new HttpError(404, m);
/**
 * De reden van een fout, geschikt om aan een gebruiker te tonen. Technische meldingen (database, programmafout) gaan naar het serverlogboek;
 * de gebruiker ziet dan een gewone zin.
 */
export function why(e: unknown, instead = "Er ging iets mis in het CRM. Probeer het opnieuw"): string {
  const x = e as Error, m = String(x?.message ?? e ?? "").trim(); if (!(e instanceof HttpError) && (!m || m.length > 600 || e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || e instanceof SyntaxError || /prisma/i.test(`${x?.name} ${x?.constructor?.name}`) || /invocation|__TURBOPACK|\bat .+:\d+:\d+|ENOENT|EACCES|Command failed/.test(m))) { console.error("Onverwachte fout:", e); return instead; } return m;
}
export const forbidden = (m = "U heeft geen toegang tot dit onderdeel") => new HttpError(403, m);

export type Actor = { id: string | null; name: string; email: string; role: string; customerId: string | null; employeeId: string | null; perms: string[]; sessionId?: string; apiKey?: boolean; via?: Via };
export class Ctx {
  constructor(public req: Request, public params: Record<string, string>, public url: URL, private actor: Actor | null, public ip: string) {}
  get user(): Actor { if (!this.actor) throw new HttpError(401, "Log eerst in"); return this.actor; }
  get maybeUser() { return this.actor; }
  can(p: string) { return !!this.actor && allows(this.actor.perms, p) && (!this.actor.via || claudeMayUse(this.actor.via, p)); }
  need(p: string) { if (!this.can(p)) throw forbidden(); }
  q(k: string) { const v = this.url.searchParams.get(k); return v === null || v === "" ? undefined : v; }
  async body<T extends z.ZodType>(schema: T): Promise<z.infer<T>> {
    let raw: unknown; try { raw = await this.req.json(); } catch { throw bad("Ongeldige gegevens ontvangen"); }
    const out = schema.parse(raw) as any;
    // Bij gedeeltelijk wijzigen tellen alleen de meegestuurde velden; standaardwaarden mogen bestaande gegevens nooit overschrijven.
    if (this.req.method === "PATCH" && raw && typeof raw === "object" && out && typeof out === "object" && !Array.isArray(out)) for (const k of Object.keys(out)) if (!(k in (raw as object))) delete out[k];
    return out;
  }
}
export type Handler = (c: Ctx) => Promise<unknown>;
export type RouteDef = { method: string; path: string; perm: string; handler: Handler; doc?: string; re: RegExp; keys: string[]; tag: string };
const g = globalThis as unknown as { __routes?: Map<string, RouteDef> };
export const routes = (g.__routes ??= new Map<string, RouteDef>());

/** perm: "public", "auth" (elke ingelogde gebruiker) of een recht zoals "quotes.write". */
export function route(method: string, path: string, perm: string, handler: Handler, doc?: string) {
  const keys: string[] = [];
  const re = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  routes.set(`${method} ${path}`, { method, path, perm, handler, doc, re, keys, tag: path.split("/")[1] });
}
export function match(method: string, path: string) {
  let best: { r: RouteDef; params: Record<string, string> } | null = null;
  for (const r of routes.values()) {
    if (r.method !== method) continue;
    const m = r.re.exec(path); if (!m) continue;
    if (!best || r.keys.length < best.r.keys.length) best = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return best;
}
const HIDDEN = new Set(["passwordHash", "totpSecret", "recoveryCodes", "passwordEnc", "oauthEnc", "tokenHash", "keyHash", "tokens", "secret"]);
export function plain(v: any): any {
  if (v === null || v === undefined || typeof v !== "object") return v;
  if (v instanceof Date) return v.toISOString();
  if (Prisma.Decimal.isDecimal(v)) return Number(v);
  if (Array.isArray(v)) return v.map(plain);
  const o: any = {}; for (const k in v) if (!HIDDEN.has(k)) o[k] = k === "codeEnc" ? (v[k] ? "••••••" : null) : plain(v[k]); return o;
}
export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(plain(data) ?? null), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
  if (e instanceof z.ZodError) return json({ error: e.issues.map((i) => i.message).join(". "), fields: Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message])) }, 422);
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return json({ error: "Dit bestaat al (dubbele invoer voorkomen)" }, 409);
    if (e.code === "P2025") return json({ error: "Niet gevonden" }, 404);
    if (e.code === "P2003" || e.code === "P2014") return json({ error: "Kan niet verwijderen of koppelen: er zijn nog gekoppelde gegevens" }, 409);
  }
  console.error(e); return json({ error: "Er ging iets mis op de server. De fout is vastgelegd." }, 500);
}
export function file(data: Buffer | Uint8Array, name: string, mime: string, inline = false) {
  return new Response(new Uint8Array(data), { headers: { "content-type": mime, "content-length": String(data.length), "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } });
}
