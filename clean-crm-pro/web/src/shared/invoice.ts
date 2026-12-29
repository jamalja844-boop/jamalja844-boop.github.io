import { D } from "./calc";
// Ontwerpen voor facturen. Deze lijst wordt gebruikt door de galerij én door de opmaak van de PDF, zodat er maar één bron is.
export type InvoiceFont = "instrument" | "arimo" | "schreef" | "franklin";
export type LayoutKey = "huidig" | "klassiek" | "modern" | "luxe" | "minimaal" | "zakelijk" | "compact" | "zijbalk" | "bedrag" | "brief" | "raster";
export type LayoutInfo = { key: LayoutKey; label: string; text: string; font: InvoiceFont };
export const CURRENT: LayoutInfo = { key: "huidig", label: "Huidig ontwerp", text: "Het ontwerp dat uw facturen nu al hebben.", font: "arimo" };
export const LAYOUTS: LayoutInfo[] = [
  { key: "klassiek", label: "Klassiek", text: "Gecentreerd logo, schreefletter en dunne lijnen.", font: "schreef" },
  { key: "modern", label: "Modern", text: "Grote titel in uw huisstijl, met het totaal in een kleurvlak.", font: "instrument" },
  { key: "luxe", label: "Luxe", text: "Donkere kop met wit logo en veel rust.", font: "schreef" },
  { key: "minimaal", label: "Minimaal", text: "Alleen tekst en witruimte. Zuinig met inkt.", font: "instrument" },
  { key: "zakelijk", label: "Zakelijk", text: "Strakke vakken en een tabel met kolomlijnen.", font: "arimo" },
  { key: "compact", label: "Compact", text: "Kleine regels, zodat veel posten op één pagina passen.", font: "franklin" },
  { key: "zijbalk", label: "Zijbalk", text: "Uw gegevens in een gekleurde balk links.", font: "instrument" },
  { key: "bedrag", label: "Bedrag voorop", text: "Bedrag en vervaldatum staan groot bovenaan.", font: "franklin" },
  { key: "brief", label: "Brief", text: "Adres op de plek van het envelopvenster, met betaalstrook.", font: "arimo" },
  { key: "raster", label: "Raster", text: "Groot factuurnummer en zware lijnen.", font: "franklin" },
];
export const ALL_LAYOUTS = [CURRENT, ...LAYOUTS];
/** dark: koppen en vlakken met witte tekst. main: accent. tint: lichte vlakken. line: lijnen. */
export type Palette = { dark: string; main: string; tint: string; line: string };
export type ColorKey = "huis" | "antraciet" | "groen" | "wijnrood" | "eigen";
export const COLORS: ({ key: ColorKey; label: string } & Palette)[] = [
  { key: "huis", label: "Huisblauw", dark: "#0b3352", main: "#1668b8", tint: "#eaf2f9", line: "#c6d6e4" },
  { key: "antraciet", label: "Antraciet", dark: "#20272e", main: "#4a5663", tint: "#eff1f3", line: "#cfd4d9" },
  { key: "groen", label: "Donkergroen", dark: "#123f33", main: "#1d7357", tint: "#e8f3ee", line: "#c4dbd1" },
  { key: "wijnrood", label: "Wijnrood", dark: "#4a1628", main: "#96304e", tint: "#f8ecf0", line: "#e2cad3" },
];
export const FONTS: { key: InvoiceFont; label: string }[] = [{ key: "instrument", label: "Instrument Sans (huisstijl)" }, { key: "arimo", label: "Arimo" }, { key: "franklin", label: "Libre Franklin" }, { key: "schreef", label: "Source Serif (schreefletter)" }];
/** Welke gegevens u zelf aan of uit zet. Wat wettelijk op een factuur moet staan, staat er altijd op. */
export const SHOW = [["phone", "Telefoonnummer"], ["email", "E-mailadres"], ["website", "Website"], ["contact", "Contactpersoon van de klant"], ["customerNumber", "Klantnummer"], ["reference", "Kenmerk van de klant"], ["customerKvk", "KvK-nummer van de klant"], ["qr", "Betaal-QR"]] as const;
export type ShowKey = (typeof SHOW)[number][0];
export type InvoiceDesign = { layout: LayoutKey; color: ColorKey; accent: string; font: InvoiceFont | ""; showLogo: boolean; logo: string; footer: string; show: Record<ShowKey, boolean>; favorites: string[] };
export const DESIGN: InvoiceDesign = { layout: "huidig", color: "huis", accent: "", font: "", showLogo: true, logo: "", footer: "", show: { phone: true, email: true, website: true, contact: true, customerNumber: true, reference: true, customerKvk: false, qr: true }, favorites: [] };
/** Een ontwerp wordt overal kort opgeschreven als indeling-kleur, bijvoorbeeld modern-groen. */
export const designKey = (d: { layout: string; color: string }) => (d.layout === "huidig" ? "huidig" : `${d.layout}-${d.color}`);
export function parseDesign(k?: string | null): { layout: LayoutKey; color: ColorKey } | null { if (!k) return null; if (k === "huidig") return { layout: "huidig", color: "huis" }; const [l, c] = k.split("-"); return LAYOUTS.some((x) => x.key === l) && [...COLORS.map((x) => x.key as string), "eigen"].includes(c) ? { layout: l as LayoutKey, color: c as ColorKey } : null; }
export function designLabel(k?: string | null) { const p = parseDesign(k); if (!p) return ""; const l = ALL_LAYOUTS.find((x) => x.key === p.layout)!.label; return p.layout === "huidig" ? l : `${l}, ${p.color === "eigen" ? "eigen kleur" : COLORS.find((x) => x.key === p.color)!.label.toLowerCase()}`; }

// ── Kleur en leesbaarheid ──
export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function luminance(h: string) { const [r, g, b] = rgb(h).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
/** Contrast in helderheid. Omdat kleur niet meetelt, zegt dit ook of het in zwart-wit leesbaar is. */
export function contrast(a: string, b: string) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const until = (h: string, min: number) => { let c = h; for (let i = 0; i < 40 && contrast(c, "#ffffff") < min; i++) c = mix(c, "#000000", 0.08); return c; };
/** Maakt van één eigen kleur een compleet, goed leesbaar palet. Een te lichte kleur wordt donkerder gemaakt. */
export const ownPalette = (accent: string): Palette => ({ main: until(accent, 5), dark: until(mix(accent, "#000000", 0.45), 10), tint: mix(accent, "#ffffff", 0.91), line: mix(accent, "#ffffff", 0.74) });
export const palette = (c: ColorKey, accent = ""): Palette => (c === "eigen" && isHex(accent) ? ownPalette(accent) : COLORS.find((x) => x.key === c) ?? COLORS[0]);

// ── Rekeningnummer en betaal-QR ──
export const cleanIban = (s?: string | null) => (s ?? "").replace(/\s/g, "").toUpperCase();
/** Controleert lengte en controlegetal (ISO 13616). */
export function validIban(s?: string | null) { const i = cleanIban(s); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(i) || (i.startsWith("NL") && !/^NL\d{2}[A-Z]{4}\d{10}$/.test(i))) return false; let r = 0; for (const ch of i.slice(4) + i.slice(0, 4)) for (const n of String(parseInt(ch, 36))) r = (r * 10 + Number(n)) % 97; return r === 1; }
export const showIban = (s: string) => cleanIban(s).replace(/(.{4})(?=.)/g, "$1 ");
/** Btw-id uit een EU-land. Bij Nederland ook de vaste vorm NL123456789B01. */
export const validVat = (s?: string | null) => { const v = (s ?? "").replace(/[\s.-]/g, "").toUpperCase(); return /^NL/.test(v) ? /^NL\d{9}B\d{2}$/.test(v) : /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|PL|PT|RO|SE|SI|SK|XI)[A-Z0-9+*]{2,12}$/.test(v); };
/** Inhoud van een SEPA-betaal-QR volgens de EPC-richtlijn (EPC069-12, versie 002). Geeft null als er niets te betalen valt of het IBAN niet klopt. */
export function epcPayload(o: { name: string; iban: string; amount: number; reference: string }): string | null {
  if (!validIban(o.iban) || !(o.amount >= 0.01) || o.amount > 999999999.99) return null; const t = (s: string, n: number) => s.replace(/[\r\n]+/g, " ").trim().slice(0, n);
  return ["BCD", "002", "1", "SCT", "", t(o.name, 70), cleanIban(o.iban), `EUR${D(o.amount).toFixed(2)}`, "", "", t(o.reference, 140)].join("\n");
}
export const VERLEGD = "Btw verlegd";
/** Uitleg bij het vinkje. Het CRM kiest dit nooit zelf. */
export const VERLEGD_UITLEG = "Bij btw verlegd rekent u geen btw en geeft uw klant de btw zelf aan. Dat mag alleen in de gevallen die de Belastingdienst noemt, en alleen aan een ondernemer met een btw-id. Twijfelt u, vraag het dan eerst aan uw boekhouder.";
