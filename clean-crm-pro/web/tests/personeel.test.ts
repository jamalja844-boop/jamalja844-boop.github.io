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

describe("personeel en planning", () => {
  const plan = async (e: any, k: any, start: Date, mins = 120, extra: any = {}) => admin.post("/events", { title: "Schoonmaak", type: "SCHOONMAAK", startAt: start.toISOString(), endAt: new Date(+start + mins * 60e3).toISOString(), customerId: k.id, employeeIds: [e.id], ...extra });
  it("waarschuwt bij dubbele planning", async () => { const e = (await user("MEDEWERKER", { employee: true })).employee!; const k = await customer(admin); const s = new Date(Date.now() + 5 * 864e5); s.setHours(10, 0, 0, 0); ok(await plan(e, k, s)); const r = await plan(e, k, new Date(+s + 36e5)); expect(r.status).toBe(409); expect(r.body.conflicts.length).toBeGreaterThan(0); ok(await plan(e, k, new Date(+s + 36e5), 60, { force: true })); });
  it("laat een medewerker alleen eigen diensten zien en klokken", async () => {
    const m = await user("MEDEWERKER", { employee: true }), x = await user("MEDEWERKER", { employee: true }); const k = await customer(admin), k2 = await customer(admin); const loc = ok(await admin.post("/locations", { customerId: k.id, name: "Kantoor" })), loc2 = ok(await admin.post("/locations", { customerId: k2.id, name: "Ander" })); const s = new Date(Date.now() - 10 * 60e3); const ev = ok(await plan(m.employee, k, s, 120, { locationId: loc.id })); ok(await plan(x.employee, k2, s, 120, { locationId: loc2.id })); const day = new Date(+s - s.getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
    const t = ok(await m.get(`/self/today?date=${day}`)); expect(t.shifts.map((z: any) => z.id)).toEqual([ev.id]); expect(JSON.stringify(t)).not.toContain(k2.name); const q2 = (await db.location.findUnique({ where: { id: loc2.id } }))!.qrToken, q1 = (await db.location.findUnique({ where: { id: loc.id } }))!.qrToken; expect((await m.post("/self/clock-in", { qr: q2 })).status).toBe(400); const c = ok(await m.post("/self/clock-in", { qr: q1 })); expect(c.source).toBe("QR"); expect(c.hourlyCost).toBeUndefined(); expect((await m.post("/self/clock-in", { eventId: ev.id })).status).toBe(400); await db.timeEntry.update({ where: { id: c.id }, data: { startAt: new Date(Date.now() - 90 * 60e3) } }); const o = ok(await m.post("/self/clock-out", { breakMinutes: 15 })); expect(o.minutes).toBe(75); expect(ok(await m.get("/self/hours")).rows.every((r: any) => r.employeeId === m.employee!.id)).toBe(true); expect((await x.post("/self/clock-out", {})).status).toBe(400);
    ok(await admin.post("/time/approve", { ids: [o.id], status: "GOEDGEKEURD" })); expect((await admin.post("/time", { employeeId: m.employee!.id, startAt: new Date(Date.now() - 60 * 60e3).toISOString(), endAt: new Date().toISOString() })).status).toBe(400); expect((await m.post("/self/leaves", { type: "VAKANTIE", startDate: D(10) })).status).toBe(400); ok(await m.post("/self/leaves", { type: "VAKANTIE", startDate: D(10), endDate: D(12) })); ok(await m.post("/self/mileages", { date: D(0), fromPlace: "Zeist", toPlace: "Utrecht", km: "12,5" })); for (const p of ["leaves", "mileages", "keys"]) ok(await m.get(`/self/${p}`));
  });
  it("meldt één keer wie niet op tijd is ingeklokt", async () => { const m = await user("MEDEWERKER", { employee: true }); const k = await customer(admin); ok(await plan(m.employee, k, new Date(Date.now() - 30 * 60e3))); await lateJob(); await lateJob(); const n = await db.notification.count({ where: { userId: admin.id, title: { contains: m.employee!.lastName }, type: { startsWith: "TELAAT" } } }); expect(n).toBe(1); });
  it("exporteert uren naar Excel en PDF", async () => { const x = await admin.get(`/time?from=${D(-10)}&to=${D(1)}&export=xlsx`); expect(x.body.subarray(0, 2).toString()).toBe("PK"); const p = await admin.get(`/time?from=${D(-10)}&to=${D(1)}&export=pdf`); expect(p.body.subarray(0, 4).toString()).toBe("%PDF"); ok(await admin.get("/time/week")); });
});

