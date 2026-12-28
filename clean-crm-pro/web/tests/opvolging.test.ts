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

describe("opvolging", () => {
  const sent = async (type = "ZAKELIJK", days = 4) => { const k = await customer(admin, { type }); const q = await quote(k, { type }); ok(await admin.post(`/quotes/${q.id}/status`, { status: "VERZONDEN" })); await db.quote.update({ where: { id: q.id }, data: { sentAt: new Date(Date.now() - days * 864e5) } }); await db.followUp.deleteMany({ where: { quoteId: q.id } }); await planFollowUps(q.id); await db.followUp.updateMany({ where: { quoteId: q.id, step: { lte: 1 } }, data: { dueAt: new Date(Date.now() - 36e5) } }); return { k, q }; };
  it("zet een herinnering klaar als concept en verstuurt niets", async () => { const { q } = await sent(); await processFollowUps(); const f = await db.followUp.findMany({ where: { quoteId: q.id }, orderBy: { step: "asc" } }); expect(f.length).toBe(4); expect(f.some((x) => x.status === "CONCEPT")).toBe(true); expect(await db.email.count({ where: { quoteId: q.id } })).toBe(0); });
  it("stopt bij een antwoord van de klant", async () => { const { k, q } = await sent(); await db.email.create({ data: { direction: "IN", fromEmail: k.email, to: ["info@x.nl"], subject: "Re: offerte", text: "Wij denken er nog over na.", customerId: k.id, sentAt: new Date() } }); await processFollowUps(); const f = await db.followUp.findMany({ where: { quoteId: q.id } }); expect(f.every((x) => ["GESTOPT", "OVERGESLAGEN"].includes(x.status)), JSON.stringify(f.map((x) => [x.step, x.status]))).toBe(true); });
  it("stopt bij afwijzing en bij een verzoek om geen contact", async () => { const a = await sent(); ok(await admin.post(`/quotes/${a.q.id}/status`, { status: "AFGEWEZEN", reason: "Te duur" })); expect(await db.followUp.count({ where: { quoteId: a.q.id, status: { in: ["GEPLAND", "CONCEPT"] } } })).toBe(0); const b = await sent(); await db.customer.update({ where: { id: b.k.id }, data: { doNotContact: true } }); await processFollowUps(); expect(await db.followUp.count({ where: { quoteId: b.q.id, status: { in: ["GEPLAND", "CONCEPT"] } } })).toBe(0); });
  it("benadert particulieren standaard niet", async () => { const { q } = await sent("PARTICULIER"); await processFollowUps(); expect(await db.followUp.count({ where: { quoteId: q.id, status: "CONCEPT", kind: "EMAIL" } })).toBe(0); });
  it("alleen de beheerder kan automatisch versturen aanzetten", async () => { const m = await user("MANAGER"); await setSetting("roles", { MANAGER: ["settings.read", "settings.write"] }); expect((await m.put("/settings/followup", { value: { autoSend: true } })).status).toBe(403); await setSetting("roles", {}); });
});

