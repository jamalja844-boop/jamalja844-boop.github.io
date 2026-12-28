import { randomBytes } from "node:crypto";
import { dispatch } from "@/server/dispatch";
import { db } from "@/server/db";
import { hashPassword } from "@/server/crypto";
import { seed } from "@/server/seed";
export const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
export const uniq = (p = "x") => p + randomBytes(4).toString("hex");
const ip = () => `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
export type R = { status: number; body: any; raw: Response };
export async function call(token: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<R> {
  const form = body instanceof FormData; const res = await dispatch(new Request("http://localhost:3100/api/v1" + path, { method, headers: { "x-real-ip": ip(), ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && !form && { "content-type": "application/json" }), ...headers }, body: form ? body : body !== undefined ? JSON.stringify(body) : undefined }));
  const raw = res.clone(); const ct = res.headers.get("content-type") ?? ""; return { status: res.status, body: ct.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()), raw };
}
export async function user(role: string, extra: { customerId?: string; employee?: boolean } = {}) {
  const email = `${uniq("u")}@test.local`; const u = await db.user.create({ data: { name: `Test ${role.toLowerCase()}`, email, role, passwordHash: await hashPassword("Wachtwoord1234"), customerId: extra.customerId } }); const e = extra.employee ? await db.employee.create({ data: { number: uniq("M"), firstName: "Med", lastName: uniq("W"), hourlyCost: 20, userId: u.id } }) : null;
  const r = await call(null, "POST", "/auth/login", { email, password: "Wachtwoord1234", kind: "mobile" }); if (!r.body.token) throw new Error(JSON.stringify(r.body)); const t = r.body.token as string; return { id: u.id, email, token: t, employee: e, get: (p: string) => call(t, "GET", p), post: (p: string, b: unknown = {}) => call(t, "POST", p, b), patch: (p: string, b: unknown) => call(t, "PATCH", p, b), put: (p: string, b: unknown) => call(t, "PUT", p, b), del: (p: string) => call(t, "DELETE", p) };
}
export const ready = () => seed();
export const customer = async (u: Awaited<ReturnType<typeof user>>, d: any = {}) => { const r = await u.post("/customers", { name: uniq("Klant ") + " BV", email: `${uniq("k")}@klant.test`, street: "Dorpsstraat 1", postcode: "3700 AA", city: "Zeist", region: "Utrecht", ...d }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return r.body; };
export { db };
