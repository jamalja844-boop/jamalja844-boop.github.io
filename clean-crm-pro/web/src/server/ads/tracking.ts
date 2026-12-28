import { createHash } from "node:crypto";
import { db } from "../db";
import { publish } from "../redis";
import { graph, metaConfig } from "./meta";

/** Zoekt bij een aanvraag de advertentie op aan de hand van de vaste meetcodes in de link. */
export async function attribute(t: Record<string, any> | null | undefined): Promise<{ adCampaignId: string | null; adId: string | null }> {
  const cid = typeof t?.utm_campaign === "string" ? t.utm_campaign : null, aid = typeof t?.utm_content === "string" ? t.utm_content : null; if (!cid && !aid) return { adCampaignId: null, adId: null }; const ad = aid ? await db.ad.findUnique({ where: { id: aid }, select: { id: true, campaignId: true } }) : null; if (ad) return { adCampaignId: ad.campaignId, adId: ad.id }; const c = cid ? await db.adCampaign.findUnique({ where: { id: cid }, select: { id: true } }) : null; return { adCampaignId: c?.id ?? null, adId: null };
}
export type SiteEvent = { type: "BEZOEK" | "BELLEN" | "WHATSAPP" | "FORMULIER"; page?: string | null; visitor?: string | null; tracking?: Record<string, any>; consent?: boolean };
/** Een meting van de website. Zonder toestemming wordt alleen geteld: geen bezoekerskenmerk en niets naar advertentieplatformen. */
export async function recordEvent(e: SiteEvent) { const a = await attribute(e.tracking); const t = e.tracking ?? {}; const utm = Object.fromEntries(Object.entries(t).filter(([k, v]) => k.startsWith("utm_") && v)); const lp = e.page ? await db.landingPage.findFirst({ where: { wpUrl: e.page.split("?")[0] }, select: { id: true } }) : null; const r = await db.adEvent.create({ data: { type: e.type, page: e.page?.split("?")[0].slice(0, 500), visitor: e.consent ? e.visitor : null, source: (t.utm_source as string) ?? null, utm, campaignId: a.adCampaignId, adId: a.adId, landingId: lp?.id } }); if (e.type !== "BEZOEK") await publish(["ads"]); return r.id; }
const h = (s?: string | null) => (s ? createHash("sha256").update(s.trim().toLowerCase()).digest("hex") : undefined);
const phone = (s?: string | null) => { const d = (s ?? "").replace(/\D/g, ""); return d ? h(d.startsWith("00") ? d.slice(2) : d.startsWith("0") ? `31${d.slice(1)}` : d) : undefined; };
/** Meldt een aanvraag aan Meta (Conversions API). Alleen met toestemming van de bezoeker en altijd versleuteld. */
export async function sendMetaLead(dealId: string): Promise<{ sent: boolean; why?: string }> {
  const d = await db.deal.findUnique({ where: { id: dealId }, include: { customer: true, contact: true } }); if (!d) return { sent: false, why: "Aanvraag niet gevonden" }; const t = d.tracking as any; const c = await metaConfig(); if (!c.enabled || !c.pixelId || !c.sec?.token) return { sent: false, why: "Meta-pixel niet gekoppeld" }; if (t?.consent !== true) return { sent: false, why: "Geen toestemming voor marketingcookies" }; const at = Math.floor(+d.createdAt / 1000); if (Date.now() / 1000 - at > 6.5 * 86400) return { sent: false, why: "Aanvraag is ouder dan zeven dagen" };
  const [first, ...rest] = (d.contact?.name ?? "").trim().split(/\s+/); await graph("POST", `${c.pixelId}/events`, { data: [{ event_name: "Lead", event_time: at, event_id: t.event_id ?? d.id, action_source: "website", event_source_url: t.page ?? t.landing, user_data: Object.fromEntries(Object.entries({ em: h(d.contact?.email ?? d.customer.email), ph: phone(d.contact?.phone ?? d.customer.phone), fn: h(first), ln: h(rest.join(" ") || null), ct: h(d.customer.city?.replace(/\s/g, "")), zp: h(d.customer.postcode?.replace(/\s/g, "")), country: h("nl"), fbp: t.fbp, fbc: t.fbc, client_user_agent: t.ua, client_ip_address: t.ip }).filter(([, v]) => v)), custom_data: { lead_event_source: "CLEAN CRM PRO" } }] });
  await db.adEvent.create({ data: { type: "AANVRAAG", dealId: d.id, campaignId: d.adCampaignId, adId: d.adId, page: t.page?.split?.("?")[0], sent: { meta: new Date().toISOString() } } }); return { sent: true };
}
