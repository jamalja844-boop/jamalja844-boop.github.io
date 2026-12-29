import { beforeAll, describe, expect, it } from "vitest";
import { call, customer, db, PNG, ready, uniq, user } from "./helpers";
import { totp } from "@/server/crypto";
import { routes } from "@/server/http";
import { runAutomations } from "@/server/modules/automations";
import { planFollowUps, processFollowUps } from "@/server/modules/followup";
import { setSetting } from "@/server/settings";
import { lateJob } from "@/server/modules/staff";
import { createBackup, restoreBackup, backupPath, verifyBackup } from "@/server/backup";

type U = Awaited<ReturnType<typeof user>>; let admin: U; const ok = (r: { status: number; body: any }) => { expect(r.status, JSON.stringify(r.body)?.slice(0, 400)).toBe(200); return r.body; }; const D = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
beforeAll(async () => { await ready(); admin = await user("BEHEERDER"); });

describe("AVG en back-up", () => {
  it("anonimiseert na bevestiging en bewaart facturen", async () => { const k = await customer(admin); const i = ok(await admin.post("/invoices", { customerId: k.id, serviceFrom: D(0), lines: [{ description: "w", quantity: 1, unitPrice: 10, vatRate: 21 }] })); ok(await admin.post(`/invoices/${i.id}/finalize`)); const x = await admin.get(`/customers/${k.id}/privacy-export`); expect(x.body.name).toBe(k.name); expect((await admin.post(`/customers/${k.id}/anonymize`, { confirm: "nee" })).status).toBe(400); ok(await admin.post(`/customers/${k.id}/anonymize`, { confirm: k.number })); const r = await db.customer.findUniqueOrThrow({ where: { id: k.id } }); expect(r.email).toBeNull(); expect(r.anonymizedAt).toBeTruthy(); expect(await db.invoice.count({ where: { customerId: k.id } })).toBe(1); });
  it("zet ook een back-up terug van vóór een update met nieuwe tabellen", async () => { const k = await customer(admin), b = await createBackup(); await db.$executeRawUnsafe(`CREATE TABLE "NieuwNaUpdate" (id text PRIMARY KEY, "userId" text NOT NULL REFERENCES "User"(id) ON DELETE CASCADE)`); await db.$executeRawUnsafe(`INSERT INTO "NieuwNaUpdate" VALUES ('x', '${admin.id}')`); await db.customer.delete({ where: { id: k.id } }); await restoreBackup(backupPath(b.name)); expect((await db.customer.findUnique({ where: { id: k.id } }))?.name).toBe(k.name); const [t] = await db.$queryRawUnsafe<{ t: string | null }[]>(`SELECT to_regclass('"NieuwNaUpdate"')::text AS t`); expect(t.t, "de update kan daarna opnieuw worden uitgevoerd").toBeNull(); });
  it("maakt een versleutelde back-up die echt terug te zetten is", async () => { const k = await customer(admin); const b = await createBackup(); await verifyBackup(b.name); await db.customer.delete({ where: { id: k.id } }); await restoreBackup(backupPath(b.name)); expect((await db.customer.findUnique({ where: { id: k.id } }))?.name).toBe(k.name); });
});
