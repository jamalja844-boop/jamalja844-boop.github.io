import { o } from "./constants";
import { FORMATS, type Format } from "./ads";

/** Netwerken voor gewone (onbetaalde) berichten. De grenzen komen uit de documentatie van de platformen en van Metricool. */
export type Network = { key: string; label: string; metricool: string; max: number; needs?: "BEELD" | "FOTO" | "VIDEO"; formats: string[]; color: string; note?: string };
export const NETWORKS: Network[] = [
  { key: "FACEBOOK", label: "Facebook", metricool: "facebook", max: 5000, formats: ["BERICHT", "REEL"], color: "#0866ff" },
  { key: "INSTAGRAM", label: "Instagram", metricool: "instagram", max: 2200, needs: "BEELD", formats: ["BERICHT", "REEL", "VERHAAL"], color: "#c13584", note: "Links in de tekst zijn op Instagram niet aan te klikken." },
  { key: "TIKTOK", label: "TikTok", metricool: "tiktok", max: 2200, needs: "BEELD", formats: ["BERICHT", "REEL"], color: "#111111" },
  { key: "YOUTUBE", label: "YouTube", metricool: "youtube", max: 5000, needs: "VIDEO", formats: ["BERICHT", "REEL"], color: "#e60023" },
  { key: "GOOGLE", label: "Google Bedrijfsprofiel", metricool: "gmb", max: 1500, formats: ["BERICHT"], color: "#1a73e8", note: "Een video kan niet bij een tekstbericht op Google." },
  { key: "LINKEDIN", label: "LinkedIn", metricool: "linkedin", max: 3000, formats: ["BERICHT"], color: "#0a66c2" },
  { key: "THREADS", label: "Threads", metricool: "threads", max: 500, formats: ["BERICHT"], color: "#222222" },
  { key: "X", label: "X", metricool: "twitter", max: 280, formats: ["BERICHT"], color: "#222222" },
  { key: "BLUESKY", label: "Bluesky", metricool: "bluesky", max: 300, formats: ["BERICHT"], color: "#0b7bdc" },
];
export const network = (k?: string | null) => NETWORKS.find((n) => n.key === k) ?? { key: String(k), label: String(k), metricool: String(k).toLowerCase(), max: 2000, formats: ["BERICHT"], color: "#5a6b7b" } as Network;

export const SOCIAL_OPTIONS = {
  format: [o("BERICHT", "Bericht"), o("REEL", "Reel of Short"), o("VERHAAL", "Verhaal")],
  status: [o("CONCEPT", "Te beoordelen", "amber"), o("GOEDGEKEURD", "Goedgekeurd", "blue"), o("GEPLAND", "Ingepland", "violet"), o("BEZIG", "Wordt geplaatst", "blue"), o("GEPUBLICEERD", "Geplaatst", "green"), o("DEELS", "Deels geplaatst", "amber"), o("FOUT", "Niet gelukt", "red")],
  target: [o("WACHT", "Wacht", "grey"), o("BEZIG", "Bezig", "blue"), o("GEPLAATST", "Geplaatst", "green"), o("ONZEKER", "Controleer dit", "amber"), o("FOUT", "Niet gelukt", "red")],
  topic: [o("DIENST", "Dienst uitgelicht"), o("TIP", "Schoonmaaktip"), o("LOKAAL", "In uw regio"), o("SEIZOEN", "Dit seizoen"), o("VRAAG", "Vraag aan volgers"), o("AANVRAAG", "Zo vraagt u een offerte aan")],
} as const;
/** Beeldverhoudingen per soort bericht. Instagram accepteert in de tijdlijn 4:5 tot en met 1,91:1. */
export const RATIOS: Record<string, Format[]> = { BERICHT: ["4:5", "1:1", "1.91:1"], REEL: ["9:16"], VERHAAL: ["9:16"] };
export const RATIO_LABEL: Record<string, string> = { "4:5": "Staand", "1:1": "Vierkant", "1.91:1": "Liggend", "9:16": "Schermvullend" };
export const ratioOf = (format: string, ratio?: string | null): Format => { const l = RATIOS[format] ?? RATIOS.BERICHT; return ratio && ratio in FORMATS && l.includes(ratio as Format) ? (ratio as Format) : l[0]; };

/** De tekst zoals hij op het netwerk komt: tekst, link en hashtags onder elkaar. */
export function fullText(p: { text: string; hashtags?: string[]; link?: string | null; format?: string }, net?: string): string {
  if (p.format === "VERHAAL") return ""; const tags = net === "GOOGLE" ? [] : p.hashtags ?? []; const link = p.link && net !== "INSTAGRAM" && net !== "TIKTOK" ? p.link : ""; return [p.text.trim(), link, tags.map((t) => `#${t}`).join(" ")].filter(Boolean).join("\n\n");
}
export const cleanTag = (t: string) => t.replace(/^#+/, "").normalize("NFC").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 60);
export type Media = { kind: "GEEN" | "FOTO" | "VIDEO"; count: number; seconds?: number | null; width?: number | null; height?: number | null };
export type Issue = { level: "fout" | "let op"; text: string; network?: string };
/** Wat houdt dit bericht tegen, en waar moet u op letten? Dezelfde controle in het scherm en vlak voor het plaatsen. */
export function postIssues(p: { text: string; hashtags: string[]; link?: string | null; format: string; title?: string | null }, nets: string[], m: Media): Issue[] {
  const out: Issue[] = []; const no = (text: string, network?: string) => out.push({ level: "fout", text, network }), warn = (text: string, network?: string) => out.push({ level: "let op", text, network });
  if (!nets.length) no("Kies minstens één kanaal"); if (p.format === "REEL" && m.kind !== "VIDEO") no("Een Reel of Short heeft een video nodig"); if (p.format === "VERHAAL" && m.kind === "GEEN") no("Een verhaal heeft een foto of video nodig"); if (p.format !== "VERHAAL" && !p.text.trim()) no("Schrijf eerst een tekst");
  if (p.format === "VERHAAL" && p.text.trim()) warn("Een verhaal heeft geen bijschrift; de tekst wordt niet geplaatst"); if (m.kind === "FOTO" && m.count > 10) no("Kies hoogstens tien foto's"); if (p.format === "VERHAAL" && m.count > 1) no("Een verhaal heeft één foto of video");
  for (const k of new Set(nets)) { const n = network(k); const len = [...fullText(p, k)].length; if (!n.formats.includes(p.format)) { no(`${n.label} kent dit soort bericht niet`, k); continue; }
    if (len > n.max) no(`De tekst is ${len - n.max} tekens te lang voor ${n.label} (hoogstens ${n.max})`, k); if (n.needs === "VIDEO" && m.kind !== "VIDEO") no(`${n.label} heeft een video nodig`, k); if (n.needs === "BEELD" && m.kind === "GEEN") no(`${n.label} heeft een foto of video nodig`, k); if (k === "GOOGLE" && m.kind === "VIDEO") no("Google Bedrijfsprofiel accepteert geen video bij een tekstbericht", k); if (k === "INSTAGRAM" && p.hashtags.length > 30) no("Instagram staat hoogstens 30 hashtags toe", k); if (k === "YOUTUBE" && !p.title?.trim()) no("Geef de video een titel voor YouTube", k); if (k === "INSTAGRAM" && p.link && p.format === "BERICHT") warn("De link staat niet in het Instagram-bericht, omdat hij daar niet aan te klikken is", k);
    if (m.kind === "VIDEO" && m.seconds != null) { if (k === "FACEBOOK" && p.format === "REEL" && (m.seconds < 3 || m.seconds > 90)) no("Een Reel op Facebook duurt 3 tot 90 seconden", k); if (k === "INSTAGRAM" && m.seconds < 3) no("Een Reel op Instagram duurt minstens 3 seconden", k); } }
  return out;
}
export type SocialMetrics = Partial<Record<"views" | "reach" | "reactions" | "comments" | "shares" | "saves" | "clicks", number | null>>;
export const interactions = (m: SocialMetrics) => { const l = [m.reactions, m.comments, m.shares, m.saves].filter((x): x is number => typeof x === "number"); return l.length ? l.reduce((a, b) => a + b, 0) : null; };
export const WEEKDAYS = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
