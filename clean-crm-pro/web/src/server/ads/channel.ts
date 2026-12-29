import { why } from "../http";
import { createHash } from "node:crypto";
import type { Region } from "@/shared/ads";
import { db } from "../db";
import type { Ad, AdAsset, AdCampaign, LandingPage, VideoProject } from "@/generated/prisma/client";

/** Afspraken voor elk advertentieplatform. Een platform zonder werkende koppeling is niet te kiezen bij publiceren. */
export type FullCampaign = AdCampaign & { ads: (Ad & { asset: AdAsset | null; video: VideoProject | null })[]; landingPage: LandingPage | null };
export type Check = { label: string; ok: boolean; detail?: string; optional?: boolean };
export type DayStat = { externalAdId: string | null; date: string; impressions: number; reach: number | null; clicks: number; linkClicks: number | null; spend: number; leads: number | null; videoViews: number | null };
export type Estimate = { low: number; high: number } | null;
export type Channel = {
  key: string; placements: string[]; minDaily: number;
  check(): Promise<Check[]>;
  ready(): Promise<string | null>;
  publish(c: FullCampaign, day: number): Promise<void>;
  pause(c: AdCampaign): Promise<void>; resume(c: AdCampaign): Promise<void>;
  budget(c: AdCampaign, day: number): Promise<void>;
  adStatus(c: AdCampaign, adId: string, on: boolean): Promise<void>;
  stats(c: AdCampaign, from: string, to: string): Promise<DayStat[]>;
  estimate?(regions: Region[], placements: string[]): Promise<Estimate>;
};
export class ChannelError extends Error { constructor(m: string, public code?: string, public retry = false) { super(m); } }
export const uuid = (s: string) => { const h = createHash("sha256").update(s).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };

/** Eén stap bij het platform. Is hij al gelukt, dan wordt hij overgeslagen: opnieuw proberen maakt nooit iets dubbel aan. */
export async function once(o: { campaignId: string; adId?: string; platform: string; level: string; tag?: string }, make: () => Promise<string>): Promise<string> {
  const key = [o.campaignId, o.platform, o.level, o.adId ?? "", o.tag ?? ""].join(":"); const old = await db.adPlacement.findUnique({ where: { key } }); if (old?.externalId) return old.externalId;
  await db.adPlacement.upsert({ where: { key }, create: { key, campaignId: o.campaignId, adId: o.adId, platform: o.platform, level: o.level, status: "BEZIG" }, update: { status: "BEZIG", error: null } });
  try { const id = await make(); await db.adPlacement.update({ where: { key }, data: { externalId: id, status: "KLAAR", error: null } }); return id; } catch (e) { await db.adPlacement.update({ where: { key }, data: { status: "FOUT", error: why(e).slice(0, 900) } }); throw e; }
}
export const external = async (campaignId: string, platform: string, level: string, adId?: string) => (await db.adPlacement.findFirst({ where: { campaignId, platform, level, ...(adId && { adId }), externalId: { not: null } }, orderBy: { createdAt: "asc" } }))?.externalId ?? null;
/** Vaste meetcodes in de link: zo weet het CRM later precies welke advertentie een aanvraag opleverde. */
export function trackedUrl(c: FullCampaign, ad: { id: string; number: number }, source: string) { const u = new URL(c.landingUrl!); u.searchParams.set("utm_source", source); u.searchParams.set("utm_medium", "paid"); u.searchParams.set("utm_campaign", c.id); u.searchParams.set("utm_content", ad.id); return u.href; }
