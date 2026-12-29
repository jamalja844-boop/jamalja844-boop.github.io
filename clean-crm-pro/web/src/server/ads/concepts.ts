import { why as reason } from "../http";
import { z } from "zod";
import { AD_LIMITS, CLAIMS, adService, type AdServiceKey } from "@/shared/ads";
import { aiConfig, completeJson } from "../ai/provider";
import { onlyKnownNumbers } from "../modules/ai";
import type { Profile } from "./site";

export type Design = { layout: "PANEEL" | "VOLBEELD" | "KADER" | "HELDER"; tone: "DONKER" | "LICHT" | "KLEUR"; overlay: string; sub?: string; focus?: { x: number; y: number }; phone?: boolean };
export type Concept = { angle: string; headline: string; text: string; description: string; cta: string; design: Design; origin: "AI" | "SJABLOON" };
type In = { service: string; place?: string | null; profile: Profile; count?: number; brief?: string | null };

const LAY: Design["layout"][] = ["PANEEL", "VOLBEELD", "KADER", "HELDER"], TONE: Design["tone"][] = ["DONKER", "LICHT", "KLEUR"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s: string, n: number) => { if (s.length <= n) return s; const c = s.slice(0, n + 1); return c.slice(0, Math.max(c.lastIndexOf(" "), n - 14)).replace(/[,.;:\s]+$/, ""); };
const LC: Record<string, string> = { ZAKELIJK: "zakelijke schoonmaak", SCHOOL: "schoolschoonmaak", TANDARTS: "schoonmaak van tandartspraktijken", MEDISCH: "schoonmaak van praktijken" };
export const serviceName = (k: string) => LC[k] ?? adService(k).label.replace(/^(?!VvE)[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const ok = (p: Profile, re: RegExp) => p.benefits?.find((b) => b.ok && re.test(b.text)) ?? null;

/** Controle op elke tekst, ook als AI hem schreef: geen beloftes zonder bewijs en geen verzonnen getallen. */
export function problems(t: { headline: string; text: string; description?: string | null; overlay?: string; sub?: string }, p: Profile, extra = ""): string[] {
  const all = [t.headline, t.text, t.description, t.overlay, t.sub].filter(Boolean).join(" \n "); const facts = [p.name, p.description, p.phone, p.mobile, p.whatsapp, p.hours, p.street, p.postcode, ...(p.benefits ?? []).filter((b) => b.ok).flatMap((b) => [b.text, b.quote]), extra, "1 2 3"].filter(Boolean).join(" "); const out: string[] = [];
  const c = CLAIMS.exec(all); if (c && !(p.benefits ?? []).some((b) => b.ok && b.text.toLowerCase().includes(c[0].toLowerCase()))) out.push(`“${c[0]}” is een belofte die u eerst als voordeel moet bevestigen in het bedrijfsprofiel`); if (!onlyKnownNumbers(all, facts)) out.push("Er staat een getal in dat niet in uw bedrijfsprofiel voorkomt");
  if (t.headline.length > AD_LIMITS.headline) out.push(`De kop is ${t.headline.length} tekens; na ${AD_LIMITS.headline} kan hij worden afgekapt`); if ((t.description?.length ?? 0) > AD_LIMITS.description) out.push(`De beschrijving is langer dan ${AD_LIMITS.description} tekens`); if (!t.text.trim()) out.push("De advertentietekst is leeg"); return out;
}

/** Vaste invalshoeken. Alleen voordelen die de gebruiker heeft bevestigd komen in de tekst terecht. */
export function templateConcepts({ service, place, profile: p, count = 12 }: In): Concept[] {
  const s = adService(service), n = p.name?.replace(/\s+B\.?V\.?$/i, "") ?? "Wij", dn = serviceName(service), D = cap(dn), at = place ? ` in ${place}` : "", [a, b, c] = s.spot; const prive = s.type === "PARTICULIER"; const visit = ok(p, /locatiebezoek|langs/i), prijs = ok(p, /prijs|offerte op maat/i), flex = ok(p, /flexibel|buiten kantoor/i), vast = ok(p, /vaste (medewerk|team|gezicht)|vast team/i), mil = ok(p, /milieu|duurza/i), week = /ma t\/m zo/.test(p.hours ?? "") || ok(p, /(ma|maandag) t\/m (zo|zondag)|7 dagen|zeven dagen/i); const offer = visit ? "Wij komen gratis langs en maken daarna een offerte op maat." : "Vertel wat er moet gebeuren en ontvang een offerte op maat.";
  const fit = (...o: string[]) => o.find((x) => x.length <= AD_LIMITS.headline) ?? short(o[o.length - 1], AD_LIMITS.headline); type T = [string, string, string, string, string, string, string?];
  const all: (T | null)[] = [
    ["Aanbod", fit(`${D}${at}`, D), `Op zoek naar ${s.need}${at}? ${n} verzorgt de ${dn}. ${offer}`, "Vraag een offerte aan", "OFFERTE", `${cap(s.need)}${at}`, n],
    visit && ["Locatiebezoek", fit(`Gratis locatiebezoek${at}`, "Gratis locatiebezoek"), `Wij bekijken ${s.place} samen met u en bespreken wat er nodig is. Het bezoek is gratis. Daarna ontvangt u een offerte op maat.`, "Plan een bezoek dat u uitkomt", "BOEKEN", "Wij komen gratis langs", D],
    ["Tijd", prive ? "Meer vrije tijd, een schoon huis" : "U werkt, wij maken schoon", `${cap(a)}, ${b} en ${c}: wij houden het bij. Zo houdt u tijd over voor ${prive ? "wat u liever doet" : "uw eigen werk"}. ${offer}`, "Bespreek uw wensen", "OFFERTE", prive ? "Meer vrije tijd" : "U werkt. Wij maken schoon.", `${D}${at}`],
    prijs && ["Prijs", "Vooraf een duidelijke prijs", `U ontvangt een offerte met de werkzaamheden, hoe vaak wij komen en de prijs. Zo weet u vooraf waar u aan toe bent. Vraag hem aan voor ${s.place}${at}.`, "Vraag uw offerte aan", "OFFERTE", "Vooraf weten wat het kost", `${D}${at}`],
    ["Eerste indruk", "De eerste indruk begint schoon", prive ? `Een frisse ${a} en ${b} maken direct verschil. ${n} maakt ${s.place} schoon${at}. ${offer}` : `Bezoekers zien het meteen: ${a} en ${b}. ${n} houdt ${s.place}${at} verzorgd. ${offer}`, D, "OFFERTE", "De eerste indruk begint schoon", `${D}${at}`],
    flex && ["Flexibel", /buiten kantoor/i.test(flex.text) ? "Schoonmaak buiten kantoortijd" : "Schoonmaak op uw tijden", `Wij stemmen de planning af op uw tijden, zodat u zo min mogelijk van de schoonmaak merkt. ${offer}`, "Kies tijden die passen", "OFFERTE", "Schoonmaak op uw tijden", `${D}${at}`],
    ["Vraag", fit(`Wie maakt ${s.place} schoon?`, "Wie maakt bij u schoon?"), `Zoekt u iemand voor ${dn}${at}? ${n} denkt met u mee over de werkzaamheden en hoe vaak dat nodig is. ${offer}`, "Leg uw vraag aan ons voor", "CONTACT", `Wie maakt ${s.place} schoon?`, n],
    vast && ["Vast team", "Bekende gezichten op uw locatie", `Waar het kan werken wij met vaste medewerkers. Zij kennen ${s.place} en uw aandachtspunten. ${offer}`, D, "OFFERTE", "Bekende gezichten", `${D}${at}`],
    ["Overstappen", "Toe aan een ander schoonmaakbedrijf?", `Loopt de schoonmaak niet zoals u wilt? Vertel ons wat er beter kan. Wij maken een voorstel voor ${s.place}${at}. ${visit ? "Het locatiebezoek is gratis." : ""}`.trim(), "Vraag een voorstel aan", "OFFERTE", prive ? "Hulp nodig in huis?" : "Toe aan verandering?", `${D}${at}`],
    ["Drie stappen", "In drie stappen een offerte", `1. U vraagt online een offerte aan. 2. ${visit ? "Wij komen gratis kijken" : "Wij bespreken uw wensen"}. 3. U ontvangt een offerte op maat voor ${s.place}${at}.`, "Aanvragen kan online", "OFFERTE", "In drie stappen een offerte", `${D}${at}`],
    ["Doelgroep", fit(`Voor ${s.who[0].toLowerCase().replace(/^vve/, "VvE")}${at}`, `Voor ${s.who[0].toLowerCase().replace(/^vve/, "VvE")}`), `${cap(s.need)} zonder dat u er zelf achteraan hoeft. ${n} verzorgt ${a}, ${b} en ${c}. ${offer}`, D, "OFFERTE", cap(s.need), `Voor ${s.who[0].toLowerCase().replace(/^vve/, "VvE")}`],
    ["Overzicht", short(`${cap(a)}, ${b} en ${c}`, AD_LIMITS.headline), `Wat moet er schoon? Denk aan ${a}, ${b}, ${c} of ${s.spot[3]}. U kiest wat er gebeurt en hoe vaak. ${offer}`, "Stel uw wensen samen", "OFFERTE", `${cap(a)}, ${b} en ${c}`, `${D}${at}`],
    week && ["Bereikbaar", "Alle dagen bereikbaar", `Vragen over ${dn}${at}? ${n} is van maandag tot en met zondag bereikbaar. Bel ons of vraag online een offerte aan.`, p.phone ?? "Neem contact op", p.phone ? "BELLEN" : "CONTACT", "Alle dagen bereikbaar", p.phone],
    p.whatsapp ? ["WhatsApp", "Stuur ons een WhatsApp", `Een foto van ${s.place} en een korte uitleg zijn genoeg om te beginnen. ${n} reageert met de volgende stap.`, "Direct contact", "WHATSAPP", "Stuur een foto via WhatsApp", `${D}${at}`] : null,
    place ? ["Lokaal", fit(`Schoonmaak in ${place}`), `${n} verzorgt ${dn} in ${place} en omgeving. ${offer}`, `${D} in ${place}`, "OFFERTE", `Schoon in ${place}`, D] : null,
    mil && ["Milieu", "Milieubewust schoonmaken", `Waar dat past, werken wij met milieubewuste middelen. ${n} verzorgt de ${dn}${at}. ${offer}`, D, "OFFERTE", "Milieubewust schoon", `${D}${at}`],
    ["Contact", "Bespreek uw schoonmaakwensen", `Hoe vaak, op welke tijden en welke ruimtes? Samen bepalen we wat ${s.place}${at} nodig heeft. ${offer}`, "Neem contact op", "CONTACT", "Wat heeft uw pand nodig?", `${D}${at}`],
  ].map((x) => (x || null) as T | null);
  if (prive) { const last = all[all.length - 1]!; last[5] = "Wat heeft uw huis nodig?"; }
  return all.filter((x): x is T => !!x).slice(0, Math.max(10, count)).map(([angle, headline, text, description, cta, overlay, sub], i) => ({ angle, headline, text: short(text, 280), description: short(description, AD_LIMITS.description), cta, origin: "SJABLOON" as const, design: { layout: LAY[i % 4], tone: TONE[i % 3], overlay: short(overlay, AD_LIMITS.overlay), ...(sub && { sub: short(sub, 44) }), phone: cta === "BELLEN" } }));
}

const shape = z.object({ concepten: z.array(z.object({ invalshoek: z.string(), kop: z.string(), tekst: z.string(), beschrijving: z.string(), knop: z.enum(["OFFERTE", "CONTACT", "INFO", "BOEKEN", "BELLEN", "WHATSAPP"]), beeldtekst: z.string(), ondertitel: z.string() })) });
/** Minimaal tien concepten. Met AI als die is ingesteld; teksten die de controle niet halen worden vervangen door vaste invalshoeken. */
export async function makeConcepts(i: In): Promise<{ concepts: Concept[]; ai: boolean; rejected: { headline: string; why: string }[]; note?: string }> {
  const count = Math.max(1, i.count ?? 10), c = await aiConfig(), base = templateConcepts({ ...i, count: Math.max(count, 17) }); if (!c.ready) return { concepts: base.slice(0, count), ai: false, rejected: [], note: `${c.missing}. Deze concepten komen uit vaste invalshoeken met uw eigen bedrijfsgegevens.` };
  const s = adService(i.service), p = i.profile; const facts = { bedrijf: p.name, omschrijving: p.description, telefoon: p.phone, whatsapp: p.whatsapp, bereikbaar: p.hours, bevestigde_voordelen: (p.benefits ?? []).filter((b) => b.ok).map((b) => b.text), dienst: s.label, doelgroep: s.who, aandachtspunten: s.spot, plaats: i.place ?? "heel Nederland" };
  const r = await completeJson(c, `U schrijft advertenties voor Facebook en Instagram voor een Nederlands schoonmaakbedrijf. Schrijf gewoon, helder Nederlands met "u". Korte zinnen, geen uitroeptekens, geen reclametaal en geen emoji. Gebruik alleen de gegeven feiten. Verzin geen prijzen, aantallen, keurmerken, beoordelingen, garanties of resultaten. Schrijf nooit over persoonlijke eigenschappen van de lezer. Elk concept heeft een duidelijk andere invalshoek. Kop: maximaal ${AD_LIMITS.headline} tekens. Tekst: maximaal ${AD_LIMITS.text} tekens. Beschrijving: maximaal ${AD_LIMITS.description} tekens. Beeldtekst: maximaal ${AD_LIMITS.overlay} tekens. Ondertitel: maximaal 44 tekens.`, `Maak ${count + 3} concepten.\nFeiten: ${JSON.stringify(facts)}${i.brief ? `\nWens van de gebruiker: ${i.brief}` : ""}`, shape).catch((e) => ({ concepten: [], error: reason(e) }) as any);
  const good: Concept[] = [], rejected: { headline: string; why: string }[] = []; (r.concepten as z.infer<typeof shape>["concepten"]).forEach((x, k) => { const con: Concept = { angle: x.invalshoek.slice(0, 40), headline: x.kop.trim(), text: x.tekst.trim(), description: x.beschrijving.trim(), cta: x.knop, origin: "AI", design: { layout: LAY[k % 4], tone: TONE[k % 3], overlay: x.beeldtekst.slice(0, 70), sub: x.ondertitel.slice(0, 60), phone: x.knop === "BELLEN" } }; const w = problems({ ...con, overlay: con.design.overlay, sub: con.design.sub }, p, i.brief ?? ""); if (w.length) rejected.push({ headline: x.kop, why: w[0] }); else if (!good.some((g) => g.headline.toLowerCase() === con.headline.toLowerCase())) good.push(con); });
  const fill = base.filter((b) => !good.some((g) => g.headline === b.headline)); return { concepts: [...good, ...fill].slice(0, count), ai: good.length > 0, rejected, note: r.error ? `${r.error} Daarom zijn vaste invalshoeken gebruikt.` : rejected.length ? `${rejected.length} AI-teksten zijn afgekeurd bij de feitencontrole.` : undefined };
}
void ({} as AdServiceKey);
