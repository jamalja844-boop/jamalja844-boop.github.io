import { db } from "./db";
import { encrypt, decrypt } from "./crypto";
import { COMPANY } from "@/shared/constants";
import { DESIGN } from "@/shared/invoice";

export const DEFAULTS = {
  company: COMPANY,
  tariffs: { schoonmaak: 31, glas: 37, btw: 21, geldigDagen: 30, loonkostenPerUur: null as number | null, kmVergoeding: 0.23 },
  followup: { enabled: true, autoSend: false, includePrivate: false, steps: [
    { days: 3, kind: "EMAIL", template: "herinnering-1" }, { days: 7, kind: "EMAIL", template: "herinnering-2" },
    { days: 14, kind: "BELLEN" }, { days: 30, kind: "CONTROLE" }] },
  mail: { autoLead: true, notifyNewLead: true },
  roles: {} as Record<string, string[]>,
  retention: { enabled: false, leadMonths: 24, emailMonths: 36, auditMonths: 24, notificationMonths: 6, timeEntryYears: 7 },
  backup: { enabled: true, keepDays: 30 },
  security: { require2fa: false },
  ai: { provider: "geen", model: "", baseUrl: "", autoQuoteText: false },
  claude: { enabled: true },
  oauthGoogle: { clientId: "" }, oauthMicrosoft: { clientId: "", tenant: "common" },
  jortt: { enabled: false, clientId: "", pushCustomers: false, pushInvoices: false },
  uren: { enabled: false, url: "https://uren.cleanschoonmaakbedrijf.nl" },
  cleansmtp: { enabled: false, url: "https://mailing.cleanschoonmaakbedrijf.nl", listId: "" },
  whatsapp: { enabled: false, phoneNumberId: "" },
  routing: { geocode: false, startAddress: "Laan van Vollenhove 2081, 3706 GS Zeist" },
  numbering: { quote: "OFF-{jaar}-", contract: "OVK-{jaar}-", invoice: "{jaar}", credit: "C{jaar}" },
  /** Ontwerp van facturen. Het huidige ontwerp blijft de standaard totdat de gebruiker iets anders kiest. */
  invoiceDesign: DESIGN,
  attendance: { lateMinutes: 15 },
  website: { ownerId: null as string | null },
  wordpress: { url: "", user: "" },
  adsMeta: { enabled: false, appId: "", adAccountId: "", pageId: "", pageName: "", instagramId: "", instagramName: "", pixelId: "" },
  metricool: { enabled: false, userId: "", brandIds: [] as string[] },
  social: { times: [{ day: 2, time: "09:30" }, { day: 4, time: "12:15" }] as { day: number; time: string }[], autoDrafts: false, perWeek: 2, services: [] as string[], place: "" },
  /** Automatisch plaatsen. Standaard uit; alleen de beheerder zet dit aan, in het CRM. */
  socialAuto: { on: false, accountIds: [] as string[], perDay: 1, times: ["10:00", "16:00"] as string[] },
  video: { monthlyCap: 25 },
  vidEleven: { enabled: false, region: "WERELD" as "WERELD" | "EU", model: "eleven_multilingual_v2" }, vidHeygen: { enabled: false }, vidRunway: { enabled: false }, vidKling: { enabled: false }, vidGoogle: { enabled: false },
  ads: { warnAt: 80, autoSync: true, maxPerDay: null as number | null, maxPerMonth: null as number | null, autoPause: false, autoDrafts: false },
};
export type SettingKey = keyof typeof DEFAULTS;
export async function getSetting<K extends SettingKey>(key: K): Promise<(typeof DEFAULTS)[K]> {
  const s = await db.setting.findUnique({ where: { key } });
  return { ...(DEFAULTS[key] as object), ...((s?.value as object) ?? {}) } as (typeof DEFAULTS)[K];
}
export async function setSetting(key: SettingKey, value: unknown) {
  await db.setting.upsert({ where: { key }, create: { key, value: value as any }, update: { value: value as any } });
}
/** Geheimen (API-sleutels, wachtwoorden) staan AES-256-GCM-versleuteld in de database en worden nooit teruggestuurd. */
export async function getSecret(key: SettingKey): Promise<string | null> {
  const s = await db.setting.findUnique({ where: { key } }); return s?.secret ? decrypt(s.secret) : null;
}
export async function setSecret(key: SettingKey, secret: string | null) {
  const enc = secret ? encrypt(secret) : null;
  await db.setting.upsert({ where: { key }, create: { key, value: {}, secret: enc }, update: { secret: enc } });
}
export async function nextNumber(tx: { $queryRaw: any }, key: string, prefix = "", pad = 4): Promise<string> {
  const r = (await tx.$queryRaw`INSERT INTO "Sequence" ("key","last") VALUES (${key},1) ON CONFLICT ("key") DO UPDATE SET "last" = "Sequence"."last" + 1 RETURNING "last"`) as { last: number }[];
  return prefix + String(r[0].last).padStart(pad, "0");
}

/** Doorlopend nummer per jaar, bijvoorbeeld OFF-2027-0001. Nummers worden nooit hergebruikt. */
export async function docNumber(tx: { $queryRaw: any }, kind: "quote" | "contract" | "invoice" | "credit", d = new Date()) {
  const n = await getSetting("numbering"); const y = String(d.getFullYear()); return nextNumber(tx, `${kind}-${y}`, (n[kind] ?? "").replace("{jaar}", y), 4);
}
