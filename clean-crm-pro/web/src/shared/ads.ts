import { o } from "./constants";

/** De twaalf campagnesoorten van CLEAN ADS PRO. `page` is het deel van een webadres waaraan de bijpassende dienstpagina te herkennen is. */
export const AD_SERVICES = [
  { key: "KANTOOR", label: "Kantoorschoonmaak", crm: "Schoonmaak", type: "ZAKELIJK", page: /kantoor/, place: "uw kantoor", who: ["Kantoormanagers", "Facilitair managers", "Directeuren en eigenaren"], need: "een schoon kantoor", spot: ["werkplekken", "vergaderruimtes", "pantry", "sanitair"] },
  { key: "ZAKELIJK", label: "Zakelijke klanten", crm: "Schoonmaak", type: "ZAKELIJK", page: /zakelijk/, place: "uw bedrijfspand", who: ["Ondernemers", "Facilitair managers", "Vestigingsmanagers"], need: "een schoon bedrijfspand", spot: ["entree", "werkruimtes", "sanitair", "kantine"] },
  { key: "VVE", label: "VvE-schoonmaak", crm: "VvE / trappenhuis", type: "VVE", page: /vve|portiek|trappenhuis/, place: "uw gebouw", who: ["VvE-bestuurders", "VvE-beheerders", "Vastgoedbeheerders"], need: "een verzorgd trappenhuis", spot: ["trappenhuis", "entree", "lift", "bergingsgang"] },
  { key: "GLAS", label: "Glasbewassing", crm: "Glasbewassing", type: "ZAKELIJK", page: /glas(bewassing|enwasser)?/, place: "uw pand", who: ["Winkeliers", "Kantoormanagers", "VvE-bestuurders"], need: "streeploze ramen", spot: ["ramen", "kozijnen", "etalage", "glazen deuren"] },
  { key: "HORECA", label: "Horecaschoonmaak", crm: "Schoonmaak", type: "ZAKELIJK", page: /horeca|hotel|restaurant/, place: "uw horecazaak", who: ["Horeca-eigenaren", "Bedrijfsleiders", "Hotelmanagers"], need: "een gastklare zaak", spot: ["keuken", "eetzaal", "toiletten", "bar"] },
  { key: "SCHOOL", label: "Scholen en kinderopvang", crm: "Schoonmaak", type: "ZAKELIJK", page: /school|kinderopvang|onderwijs/, place: "uw school of opvang", who: ["Schooldirecteuren", "Locatiemanagers kinderopvang", "Facilitair coördinatoren"], need: "schone lokalen", spot: ["lokalen", "gangen", "toiletten", "speelruimtes"] },
  { key: "TANDARTS", label: "Tandartspraktijken", crm: "Schoonmaak", type: "ZAKELIJK", page: /tandarts/, place: "uw tandartspraktijk", who: ["Tandartsen", "Praktijkmanagers"], need: "een verzorgde praktijk", spot: ["wachtkamer", "behandelkamers", "balie", "sanitair"] },
  { key: "MEDISCH", label: "Medische praktijken", crm: "Schoonmaak", type: "ZAKELIJK", page: /medisch|zorg|praktijk|huisarts/, place: "uw praktijk", who: ["Huisartsen", "Fysiotherapeuten", "Praktijkmanagers"], need: "een verzorgde praktijk", spot: ["wachtkamer", "spreekkamers", "balie", "sanitair"] },
  { key: "VLOER", label: "Vloeronderhoud", crm: "Schoonmaak", type: "ZAKELIJK", page: /vloer/, place: "uw vloeren", who: ["Facilitair managers", "Winkeliers", "Schooldirecteuren"], need: "verzorgde vloeren", spot: ["harde vloeren", "tapijt", "entree", "looproutes"] },
  { key: "OPLEVER", label: "Opleverschoonmaak", crm: "Opleveringsschoonmaak", type: "ZAKELIJK", page: /oplever|verbouwing|bouwschoonmaak/, place: "uw nieuwe of verbouwde pand", who: ["Aannemers", "Projectontwikkelaars", "Projectleiders"], need: "een pand dat klaar is voor gebruik", spot: ["ramen", "vloeren", "kozijnen", "sanitair"] },
  { key: "DIEPTE", label: "Dieptereiniging", crm: "Schoonmaak", type: "ZAKELIJK", page: /diepte|specialistisch/, place: "uw pand", who: ["Facilitair managers", "Horeca-eigenaren", "VvE-bestuurders"], need: "een grondig gereinigd pand", spot: ["keuken", "sanitair", "vloeren", "voegen"] },
  { key: "PARTICULIER", label: "Particuliere schoonmaak", crm: "Schoonmaak", type: "PARTICULIER", page: /particulier|verhuizing|grote-schoonmaak/, place: "uw woning", who: ["Huiseigenaren", "Drukke gezinnen", "Mensen die gaan verhuizen"], need: "een schoon huis", spot: ["keuken", "badkamer", "ramen", "vloeren"] },
] as const;
export type AdServiceKey = (typeof AD_SERVICES)[number]["key"];
export const adService = (k?: string | null) => AD_SERVICES.find((s) => s.key === k) ?? AD_SERVICES[0];
export const AD_CITIES = ["Utrecht", "Amsterdam", "Rotterdam", "Eindhoven", "Zeist"] as const;

export const AD_OPTIONS = {
  service: AD_SERVICES.map((s) => o(s.key, s.label)),
  campaignStatus: [o("CONCEPT", "Concept", "grey"), o("GOEDGEKEURD", "Goedgekeurd", "blue"), o("ACTIEF", "Actief", "green"), o("GEPAUZEERD", "Gepauzeerd", "amber"), o("AFGEROND", "Afgerond", "grey"), o("FOUT", "Actie nodig", "red")],
  adStatus: [o("CONCEPT", "Te beoordelen", "amber"), o("GOEDGEKEURD", "Goedgekeurd", "green"), o("AFGEWEZEN", "Afgewezen", "grey")],
  cta: [o("OFFERTE", "Offerte aanvragen"), o("CONTACT", "Contact opnemen"), o("INFO", "Meer informatie"), o("BOEKEN", "Bezoek plannen"), o("BELLEN", "Nu bellen"), o("WHATSAPP", "Stuur een WhatsApp")],
  goal: [o("AANVRAGEN", "Meer offerteaanvragen"), o("BEZOEKERS", "Meer bezoekers op de website")],
  budgetPeriod: [o("DAG", "per dag"), o("WEEK", "per week"), o("MAAND", "per maand")],
  rights: [o("ONBEVESTIGD", "Rechten nog bevestigen", "amber"), o("EIGEN", "Eigen materiaal", "green"), o("LICENTIE", "Met licentie", "green"), o("AI", "Zelf gemaakt met AI", "green")],
  socialStatus: [o("CONCEPT", "Concept", "grey"), o("GOEDGEKEURD", "Goedgekeurd", "blue"), o("GEPLAND", "Ingepland", "violet"), o("GEPUBLICEERD", "Geplaatst", "green"), o("FOUT", "Niet gelukt", "red")],
  pageStatus: [o("CONCEPT", "Te controleren", "amber"), o("GOEDGEKEURD", "Goedgekeurd", "blue"), o("GEPUBLICEERD", "Online", "green"), o("OFFLINE", "Offline gehaald", "grey")],
} as const;

/** Waar kan worden geadverteerd; `channel` is de koppeling die dit platform bedient. */
export const AD_PLATFORMS = [
  { key: "FACEBOOK", label: "Facebook", channel: "META" }, { key: "INSTAGRAM", label: "Instagram", channel: "META" }, { key: "GOOGLE", label: "Google Zoeken", channel: "GOOGLE" }, { key: "YOUTUBE", label: "YouTube", channel: "GOOGLE" },
  { key: "TIKTOK", label: "TikTok", channel: "TIKTOK" }, { key: "LINKEDIN", label: "LinkedIn", channel: "LINKEDIN" }, { key: "MICROSOFT", label: "Microsoft Advertising", channel: "MICROSOFT" },
] as const;
export const platformLabel = (k: string) => AD_PLATFORMS.find((p) => p.key === k)?.label ?? k;

/** Omrekenen naar een bedrag per dag. Een maand telt gemiddeld 30,4 dagen, zoals de platformen dat ook doen. */
/** Naar beneden afgerond op centen, zodat zeven of dertig dagen samen nooit boven het ingevulde bedrag komen. */
export const perDay = (amount: number, period: string) => Math.floor((amount / (period === "WEEK" ? 7 : period === "MAAND" ? 31 : 1)) * 100 + 1e-6) / 100;

/** Tekstlengtes die op alle plaatsingen leesbaar blijven. */
export const AD_LIMITS = { headline: 40, text: 220, description: 60, overlay: 48 } as const;

/** Beweringen die niet mogen zonder bewijs: garanties, superlatieven en beloofde resultaten. */
export const CLAIMS = /\b(garantie|garanderen|gegarandeerd\w*|garandeert|100\s?%|nummer\s?(1|één)|nr\.?\s?1|(de|het)\s+(beste|goedkoopste|snelste|voordeligste|grootste)|goedkoopste|altijd\s+tevreden|risicoloos|niet goed,? geld terug|gecertificeerd\w*|iso[- ]?\d+|bacterievrij|virusvrij|steriel|kiemvrij)\b/i;

export type Region = { kind: "LAND" | "PROVINCIE" | "GEMEENTE" | "PLAATS" | "POSTCODE" | "STRAAL"; code: string; name: string; lat?: number; lng?: number; radius?: number; exclude?: boolean };
export const regionLabel = (r: Region) => (r.kind === "LAND" ? "Heel Nederland" : r.kind === "STRAAL" ? `${r.radius} km rond ${r.name}` : r.kind === "PROVINCIE" ? `Provincie ${r.name}` : r.kind === "GEMEENTE" ? `Gemeente ${r.name}` : r.kind === "POSTCODE" ? `Postcode ${r.name}` : r.radius ? `${r.name} (+${r.radius} km)` : r.name);
export const FORMATS = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920], "16:9": [1920, 1080], "1.91:1": [1200, 628] } as const;
export type Format = keyof typeof FORMATS;

/** De knoptekst die Facebook en Instagram zelf tonen. Een WhatsApp- of belknop naar een webpagina bestaat daar niet; die wordt "Contact opnemen". */
export const META_BUTTON: Record<string, string> = { OFFERTE: "Offerte aanvragen", CONTACT: "Contact opnemen", INFO: "Meer informatie", BOEKEN: "Nu boeken", BELLEN: "Contact opnemen", WHATSAPP: "Contact opnemen" };
