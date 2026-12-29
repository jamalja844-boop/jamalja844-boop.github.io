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

const quote = async (k: any, over: any = {}) => ok(await admin.post("/quotes", { customerId: k.id, salutation: "mevrouw Jansen", text1: "Wij maken uw pand vijf keer per week schoon.", text2: "De startdatum kiezen we in overleg.", lines: [{ description: "Kantoorschoonmaak", service: "Schoonmaak", frequency: "5 keer per week", visitsPerYear: 260, hoursPerVisit: 2, rate: 31 }], ...over }));

describe("portaal", () => {
  it("toont een klant uitsluitend eigen gegevens", async () => {
    const a = await customer(admin), b = await customer(admin); const pa = await user("KLANT", { customerId: a.id }); const qb = await quote(b); ok(await admin.post(`/quotes/${qb.id}/status`, { status: "VERZONDEN" })); const qa = await quote(a); const conc = await quote(a); ok(await admin.post(`/quotes/${qa.id}/status`, { status: "VERZONDEN" })); const ib = ok(await admin.post("/invoices", { customerId: b.id, serviceFrom: D(0), lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 21 }] })); ok(await admin.post(`/invoices/${ib.id}/finalize`)); const l = ok(await pa.get("/portal/quotes")); expect(l.map((x: any) => x.id)).toEqual([qa.id]); for (const p of [`/portal/quotes/${qb.id}/pdf`, `/portal/quotes/${conc.id}/pdf`, `/portal/invoices/${ib.id}/pdf`]) expect((await pa.get(p)).status, p).toBe(404); expect((await pa.post(`/portal/quotes/${qb.id}/accept`, { name: "Test", signature: PNG, agree: true })).status).toBe(404); const lb = ok(await admin.post("/locations", { customerId: b.id, name: "B" })); expect((await pa.post("/portal/requests", { kind: "EXTRA", date: D(5), text: "Extra beurt", locationId: lb.id })).status).toBe(404);
    ok(await pa.post(`/portal/quotes/${qa.id}/accept`, { name: "Klant A", signature: PNG, agree: true })); ok(await pa.post("/portal/requests", { kind: "EXTRA", date: D(5), text: "Extra beurt na feest" })); const f = new FormData(); f.append("title", "Vloer niet schoon"); f.append("file", new File([Buffer.from(PNG.split(",")[1], "base64")], "f.png", { type: "image/png" })); ok(await pa.post("/portal/complaints", f)); const cs = ok(await pa.get("/portal/complaints")); expect(cs[0].photos.length).toBe(1); expect((await pa.get(`/portal/documents/${cs[0].photos[0].id}`)).status).toBe(200); expect(await db.task.count({ where: { customerId: a.id, kind: "KLACHT" } })).toBe(1); ok(await pa.post("/portal/messages", { body: "Hallo" })); ok(await admin.post(`/customers/${a.id}/messages`, { body: "Dag" })); expect(ok(await pa.get("/portal/messages")).length).toBe(2); ok(await pa.patch("/portal/profile", { phone: "0301112233" })); expect((await db.customer.findUnique({ where: { id: a.id } }))!.phone).toBe("0301112233"); ok(await pa.get("/portal/home")); for (const p of ["contracts", "invoices", "planning", "quality", "documents", "profile"]) ok(await pa.get(`/portal/${p}`));
  });
});

