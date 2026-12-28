import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compare } from "@/shared/stats";
import { adviceJob, judge } from "@/server/ads/advice";
import { addDays, dateOnly } from "@/server/util";
import { db, ready, uniq, user } from "./helpers";

type U = Awaited<ReturnType<typeof user>>; let admin: U, mgr: U, sales: U; const made: string[] = []; const old: { ads: any; other: string[] } = { ads: null, other: [] };
beforeAll(async () => { await ready(); [admin, mgr, sales] = await Promise.all([user("BEHEERDER"), user("MANAGER"), user("VERKOPER")]); old.ads = await db.setting.findUnique({ where: { key: "ads" } }); old.other = (await db.adCampaign.findMany({ where: { status: "ACTIEF" }, select: { id: true } })).map((c) => c.id); await db.adCampaign.updateMany({ where: { id: { in: old.other } }, data: { status: "GEPAUZEERD" } }); });
afterAll(async () => { await db.deal.deleteMany({ where: { adCampaignId: { in: made } } }); await db.adCampaign.deleteMany({ where: { id: { in: made } } }); await db.adCampaign.updateMany({ where: { id: { in: old.other } }, data: { status: "ACTIEF" } }); await db.setting.deleteMany({ where: { key: "ads" } }); if (old.ads) await db.setting.create({ data: old.ads }); });

/** Een lopende campagne waarvan de dagcijfers bekend zijn: per advertentie [vertoningen, klikken] per dag. */
async function campaign(ads: ((day: number) => [number, number])[], o: { spend?: number; days?: number; maxCpl?: number; budget?: number } = {}) {
  const c = await db.adCampaign.create({ data: { name: `Advies ${uniq()}`, service: "KANTOOR", status: "ACTIEF", budget: o.budget ?? 10, budgetPeriod: "DAG", platforms: [], maxCpl: o.maxCpl ?? null, publishedAt: addDays(new Date(), -(o.days ?? 14)) } as any }); made.push(c.id); const days = o.days ?? 14;
  for (const [i, f] of ads.entries()) { const a = await db.ad.create({ data: { campaignId: c.id, number: i + 1, headline: `Kop ${i + 1} ${uniq()}`, text: "Tekst", status: "GOEDGEKEURD", placements: { create: { campaignId: c.id, platform: "META", level: "ADVERTENTIE", externalId: uniq(), key: uniq(), status: "KLAAR" } } } }); for (let d = 0; d < days; d++) { const [v, k] = f(d); await db.adStat.create({ data: { key: uniq(), campaignId: c.id, adId: a.id, platform: "META", date: addDays(dateOnly(), d - days), impressions: v, reach: Math.round(v / 1.2), clicks: k, linkClicks: k, spend: (o.spend ?? 10) / ads.length } }); } }
  return c.id;
}
const open = (id: string) => db.adAdvice.findMany({ where: { campaignId: id, status: "OPEN" } });

describe("A/B-test", () => {
  it("rekent de kans op toeval goed uit", () => { const c = compare({ n: 1000, x: 50 }, { n: 1000, x: 30 }); expect(c.p).toBeCloseTo(0.0226, 3); expect(c.lift).toBeCloseTo(0.667, 2); expect(compare({ n: 0, x: 0 }, { n: 10, x: 1 }).p).toBe(1); });
  it("wijst bij weinig cijfers geen winnaar aan", () => { const r = (id: string, n: number, x: number) => ({ id, number: 1, headline: id, live: true, all: { n, x }, first: { n: 0, x: 0 }, last: { n: 0, x: 0 }, spend: 1, freq: null }); expect(judge([r("a", 200, 12), r("b", 200, 2)]).state).toBe("TE_VROEG"); expect(judge([r("a", 5000, 150), r("b", 5000, 75)]).best?.id).toBe("a"); expect(judge([r("a", 5000, 100), r("b", 5000, 98)]).state).toBe("GELIJK"); expect(judge([r("a", 5000, 100)]).state).toBe("EEN"); });
});
describe("dagelijkse optimalisatie", () => {
  it("vindt zwakke, sterke en vermoeide advertenties en herhaalt een advies niet", async () => {
    const id = await campaign([() => [500, 15], () => [500, 14], () => [500, 3]]); await adviceJob(); const l = await open(id); expect(l.filter((x) => x.kind === "ZWAK").length).toBe(1); expect(l.find((x) => x.kind === "ZWAK")!.title).toBe("Zet advertentie 3 uit"); await adviceJob(); expect((await open(id)).length).toBe(l.length);
    const moe = await campaign([(d) => [600, d < 7 ? 20 : 8]]); await adviceJob(); expect((await open(moe)).map((x) => x.kind)).toContain("MOE");
  });
  it("zegt niets als er te weinig cijfers zijn", async () => { const id = await campaign([() => [20, 1], () => [20, 0]]); await adviceJob(); expect(await open(id)).toEqual([]); });
  it("adviseert bij klikken zonder aanvragen en laat een afgewezen advies rusten", async () => { const id = await campaign([() => [800, 12]], { spend: 12 }); await adviceJob(); const a = (await open(id)).find((x) => x.kind === "GEEN_AANVRAAG")!; expect(a).toBeTruthy(); expect((await sales.post(`/ads/advice/${a.id}/dismiss`, {})).status).toBe(403); expect((await mgr.post(`/ads/advice/${a.id}/dismiss`, {})).status).toBe(200); await adviceJob(); expect((await open(id)).some((x) => x.kind === "GEEN_AANVRAAG")).toBe(false); });
  it("verhoogt een budget alleen met recht en bevestiging", async () => {
    const id = await campaign([() => [800, 20]], { spend: 10, maxCpl: 60, budget: 10 }); const cu = await db.customer.create({ data: { number: uniq(), name: `Advies ${uniq()}` } }); for (let i = 0; i < 6; i++) await db.deal.create({ data: { title: "Aanvraag", customerId: cu.id, stage: "NIEUW", adCampaignId: id } as any }); await adviceJob(); const a = (await open(id)).find((x) => x.kind === "RUIMTE")!; expect(a).toBeTruthy(); expect((await mgr.post(`/ads/advice/${a.id}/apply`, { confirm: true })).status).toBe(403);
    await db.adCampaign.update({ where: { id }, data: { approval: { hash: "x" } } }); const r = await admin.post(`/ads/advice/${a.id}/apply`, {}); expect(r.status).toBe(400); expect(r.body.needsConfirm).toBe(true); expect(Number((await db.adCampaign.findUniqueOrThrow({ where: { id } })).budget)).toBe(10); expect((await admin.post(`/ads/advice/${a.id}/apply`, { confirm: true })).status).toBe(200); expect(Number((await db.adCampaign.findUniqueOrThrow({ where: { id } })).budget)).toBe(12); expect((await admin.post(`/ads/advice/${a.id}/apply`, { confirm: true })).status).toBe(400);
  });
  it("handelt alleen zelf als dat aanstaat, en laat altijd één advertentie lopen", async () => {
    const id = await campaign([() => [500, 15], () => [500, 3]]); await adviceJob(); expect(await db.adPlacement.count({ where: { campaignId: id, status: "UIT" } })).toBe(0); const cur = (await admin.get("/settings")).body.ads.value; expect((await admin.put("/settings/ads", { value: { ...cur, autoPause: true } })).status).toBe(200); await adviceJob(); expect(await db.adPlacement.count({ where: { campaignId: id, status: "UIT" } })).toBe(1); expect((await db.adAdvice.findFirst({ where: { campaignId: id, kind: "ZWAK" } }))?.handledBy).toBe("Automatisch"); await adviceJob(); expect(await db.adPlacement.count({ where: { campaignId: id, status: "UIT" } })).toBe(1);
  });
  it("toont adviezen en tests aan wie mag kijken", async () => { const r = await sales.get("/ads/advice"); expect(r.status).toBe(200); expect(r.body.tests.length).toBeGreaterThan(3); expect((await sales.post("/ads/advice/run", {})).status).toBe(403); });
});
