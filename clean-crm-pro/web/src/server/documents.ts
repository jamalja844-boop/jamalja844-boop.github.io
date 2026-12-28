import JSZip from "jszip";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { calcQuote, D, geld, getal, lineYear } from "@/shared/calc";
import { assetPath, pdfDoc, pdfFoot, pdfHead } from "./export";
import { bad } from "./http";
import { dataDir } from "./files";
import { encryptBuf, decryptBuf } from "./crypto";
import { iso, nlDate } from "./util";

// Vult de officiële Word-sjablonen van Clean Schoonmaakbedrijf. Rekenregels en teksten zijn gelijk aan de bestaande sjablonen.
const DOEL: Record<string, string> = { ZAKELIJK: "een schone en representatieve werkomgeving voor u en uw medewerkers", VVE: "een schoon en verzorgd gebouw voor alle bewoners", PARTICULIER: "een schoon en verzorgd huis", ANDERS: "een schone en verzorgde omgeving voor iedereen die het pand gebruikt" };
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dmy = (d: Date | string) => iso(new Date(d)).split("-").reverse().join("-");
async function fillDocx(asset: string, edit: (xml: string) => string): Promise<Buffer> {
  const z = await JSZip.loadAsync(await readFile(assetPath(asset))); const xml = edit(await z.file("word/document.xml")!.async("string"));
  const rest = new Set(xml.match(/\{\{#?\w+\}\}/g)); if (rest.size) throw new Error("Sjabloonvelden niet ingevuld: " + [...rest].join(", "));
  z.file("word/document.xml", xml); return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
const cell = (w: number, text: string, o: { bold?: boolean; right?: boolean; fill?: string; color?: string } = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}<w:tcMar><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="50" w:after="50"/>${o.right ? '<w:jc w:val="right"/>' : ""}</w:pPr><w:r><w:rPr>${o.bold ? "<w:b/>" : ""}<w:color w:val="${o.color ?? "333333"}"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p></w:tc>`;
function specTable(lines: any[]) {
  const W = [3700, 1900, 2300, 1625]; const head = ["Onderdeel", "Frequentie", "Per beurt", "Per jaar"];
  const b = (s: string) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="D5DCE4"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${W.reduce((a, x) => a + x)}" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(b).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${W.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid><w:tr>${head.map((h, i) => cell(W[i], h, { bold: true, fill: "1C57A5", color: "FFFFFF", right: i === 3 })).join("")}</w:tr>${lines.map((l) => `<w:tr>${cell(W[0], l.description)}${cell(W[1], l.frequency)}${cell(W[2], l.mode === "VAST" ? `€ ${geld(l.amountPerVisit)} vast` : `${getal(l.hoursPerVisit)} uur x € ${geld(l.rate)}`)}${cell(W[3], `€ ${geld(lineYear(l))}`, { right: true })}</w:tr>`).join("")}</w:tbl>`;
}
const para = (text: string, o: { size?: number; bold?: boolean; color?: string; before?: number; after?: number; brk?: boolean; right?: boolean } = {}) => `<w:p><w:pPr>${o.brk ? "<w:pageBreakBefore/>" : ""}<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 120}"/>${o.right ? '<w:jc w:val="right"/>' : ""}</w:pPr><w:r><w:rPr>${o.bold ? "<w:b/>" : ""}<w:color w:val="${o.color ?? "333333"}"/><w:sz w:val="${o.size ?? 22}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
function specPage(q: QuoteDoc, c: ReturnType<typeof calcQuote>) {
  return para("Specificatie van de offerte", { size: 32, bold: true, brk: true, after: 80, color: "1C57A5" }) + para(`${q.customer.name}, ${dmy(q.date)}`, { after: 240 }) + specTable(q.lines)
    + para(`Totaal ${q.oneOff ? "eenmalig" : "per jaar"} excl. btw: € ${geld(c.totalYear)}`, { bold: true, right: true, before: 240, after: 60 }) + para(`Btw ${getal(q.vatRate)}%: € ${geld(c.vatYear)}`, { right: true, after: 60 }) + para(`Totaal incl. btw: € ${geld(c.totalYearIncl)}`, { bold: true, right: true, after: 60, color: "1C57A5" })
    + (q.oneOff ? "" : para(`Gemiddeld per maand excl. btw: € ${geld(c.totalMonth)}`, { right: true }));
}
export type QuoteDoc = { type: string; date: Date | string; salutation: string | null; oneOff: boolean; text1: string | null; text2: string | null; glassRate: any; vatRate: any; validUntil: Date | string; lines: any[]; customer: { name: string; street: string | null; postcode: string | null; city: string | null }; contact?: { name: string } | null };
export async function quoteDocx(q: QuoteDoc) {
  const c = calcQuote(q as any); const main = q.lines.find((l) => l.mode !== "VAST") ?? q.lines[0]; const multi = q.lines.length > 1; const fixed = main.mode === "VAST";
  const upb = D(main.hoursPerVisit), n = D(main.visitsPerYear), beurt = fixed ? D(main.amountPerVisit) : upb.times(D(main.rate)), jaar = D(lineYear(main)); const part = q.type === "PARTICULIER";
  const v: Record<string, string> = { DATUM: dmy(q.date), KLANT: q.customer.name, AANHEF: q.salutation ?? "", PLAATS: q.customer.city ?? "", DOEL: DOEL[q.type] ?? DOEL.ANDERS, FREQ: main.frequency.charAt(0).toLowerCase() + main.frequency.slice(1), UPB: getal(upb), TARIEF: geld(fixed ? 0 : main.rate), GLAS: geld(q.glassRate), BTWP: getal(q.vatRate), JAAR: geld(c.totalYear), BTW: geld(c.vatYear), JAAR_INCL: geld(c.totalYearIncl), TEKST1: q.text1 ?? "", TEKST2: q.text2 ?? "" };
  if (q.oneOff) Object.assign(v, { L_UPW: "Totaal uren:", UPW: getal(upb.times(n)), L_WEEK: "Kosten per beurt:", WEEK: geld(beurt), L_MAAND: multi ? "Dit onderdeel" : "Totaal eenmalig", MAAND: geld(jaar), L_JAAR: "TOTAAL EENMALIG" });
  else {
    if (n.gte(52)) Object.assign(v, { L_UPW: "Uren per week:", UPW: getal(upb.times(n).div(52)), L_WEEK: "Kosten per week:", WEEK: geld(beurt.times(n).div(52)) }); else Object.assign(v, { L_UPW: "Uren per jaar:", UPW: getal(upb.times(n)), L_WEEK: "Kosten per beurt:", WEEK: geld(beurt) });
    Object.assign(v, { L_MAAND: multi ? "Dit deel per maand" : "Totaal per maand", MAAND: geld(jaar.div(12)), L_JAAR: "TOTAAL PER JAAR" });
  }
  const pc = `${q.customer.postcode ?? ""} ${q.customer.city ?? ""}`.trim(); const street = q.customer.street ?? "";
  return fillDocx("offerte-sjabloon.docx", (t) => {
    if (part) t = t.replace("{{KLANT}} te {{PLAATS}}", "u thuis in {{PLAATS}}");
    if (q.contact?.name && q.contact.name !== q.customer.name) Object.assign(v, { CONTACT: q.contact.name, STRAAT: street, POSTCODE_PLAATS: pc }); else { t = t.replace("t.a.v. {{CONTACT}}", "{{REGEL1}}"); Object.assign(v, { REGEL1: street, STRAAT: pc, POSTCODE_PLAATS: "" }); }
    if (fixed) t = t.replaceAll("{{UPB}} uur", "vaste prijs").replaceAll("{{UPW}} uur", "n.v.t.").replaceAll("€ {{TARIEF}}</w:t>", "n.v.t.</w:t>").replaceAll("€ {{TARIEF}} per uur", "volgens specificatie");
    if (multi) {
      t = t.replaceAll("<w:t>Schoonmaakdiensten:</w:t>", "<w:t>Alle onderdelen:</w:t>");
      if (q.lines.some((l) => /glas/i.test(l.service + l.description))) t = t.replaceAll("beschikbaar op aanvraag tegen het bovengenoemde uurtarief van € {{GLAS}}.", "<<GLASIN>>").replace(/<w:t>is<\/w:t>/g, "<w:t>is</w:t>");
      const at = t.lastIndexOf("<w:sectPr"); t = t.slice(0, at) + specPage(q, c) + t.slice(at);
      t = t.replace(/<w:t>optioneel<\/w:t>(?=(?:(?!<w:t>optioneel).)*?<<GLASIN>>)/gs, "<w:t>in</w:t>").replace(/<w:t>en<\/w:t>(?=(?:(?!<w:t>en<).)*?<<GLASIN>>)/gs, "<w:t>deze</w:t>").replaceAll("<<GLASIN>>", "offerte opgenomen, zie de specificatie.");
    }
    for (const [k, w] of Object.entries(v)) t = t.replaceAll(`{{${k}}}`, () => esc(w)); return t;
  });
}
const wText = (p: string) => [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
export function contractMissing(c: any): string[] {
  const m: string[] = []; const part = c.type === "PARTICULIER"; const need: [unknown, string][] = [[c.customer?.name, "klantnaam"], [c.customer?.street, "adres van de klant"], [c.customer?.postcode, "postcode"], [c.customer?.city, "plaats"], [c.signer, "tekenbevoegde"], [c.work, "werkzaamheden"], [c.area, "oppervlakte"], [c.frequency, "frequentie"], [c.times, "tijden"], [D(c.hoursPerVisit).gt(0) || null, "uren per beurt"], [D(c.visitsPerYear).gt(0) || null, "beurten per jaar"], [D(c.rate).gt(0) || null, "uurtarief"], [c.startDate, "startdatum"], [c.materials, "materialen"]];
  if (!part) need.push([c.customer?.kvk, "KvK-nummer van de klant"]); for (const [x, l] of need) if (!x) m.push(l); return m;
}
export async function contractDocx(c: any) {
  const miss = contractMissing(c); if (miss.length) throw bad("Vul eerst aan: " + miss.join(", "));
  const part = c.type === "PARTICULIER", een = !!c.oneOff; const upb = D(c.hoursPerVisit), n = D(c.visitsPerYear), jaar = D(c.yearAmount).gt(0) ? D(c.yearAmount) : D(lineYear({ hoursPerVisit: c.hoursPerVisit, rate: c.rate, visitsPerYear: c.visitsPerYear }));
  const bedrag = een ? jaar : D(geld(jaar.div(12)).replace(/\./g, "").replace(",", ".")); const btw = D(geld(bedrag.times(D(c.vatRate)).div(100)).replace(/\./g, "").replace(",", ".")); const adres = `${c.customer.street}, ${c.customer.postcode} ${c.customer.city}`; const start = nlDate(c.startDate);
  const prog = ((c.program ?? []) as any[]).map((p) => [p.ruimte ?? "", p.werk ?? "", p.frequentie ?? ""]).filter((p) => p.some(Boolean)); const quote = c.quote;
  const v: Record<string, string> = { NUMMER: c.number, DATUM: nlDate(c.createdAt ?? new Date()), KLANT: c.customer.name, ADRES: adres, LOCATIE: c.locationText || adres, KLANT_KVK: part ? "" : "KvK " + c.customer.kvk, KLANT_CONTACT: [c.customer.phone ?? c.customer.mobile, c.customer.email].filter(Boolean).join(", "), KLANT_VERT: part ? "" : "Vertegenwoordigd door " + c.signer, TEKEN_NAAM: c.signer,
    OFFERTE_LID: quote ? `Deze overeenkomst hoort bij de offerte van ${nlDate(quote.date)}. Bij verschillen geldt deze overeenkomst.` : "", WERK: c.work, OPP: c.area, FREQ: c.frequency, TIJDEN: c.times, UPB: getal(upb), START: start, L_START: een ? "Datum van de schoonmaak" : "Eerste schoonmaakbeurt", PROGRAMMA_LID: prog.length ? "In bijlage 1 staat per ruimte wat Opdrachtnemer schoonmaakt en hoe vaak." : "Opdrachtnemer maakt schoon wat in de tabel hierboven staat.",
    TARIEF: geld(c.rate), BEDRAG: geld(bedrag), BTWP: getal(c.vatRate), BTW: geld(btw), INCL: geld(bedrag.plus(btw)), L_BEDRAG: een ? "Totaalbedrag" : "Vast bedrag per maand", PRIJS_LID: een ? "Het bedrag geldt voor de hele opdracht, zoals beschreven in artikel 2." : `Het maandbedrag is elke maand gelijk. Het is het jaarbedrag van € ${geld(jaar)} excl. btw (${getal(n)} beurten), gedeeld door twaalf.`,
    MATERIAAL_LID: c.materials === "OVERLEG" ? "Partijen spreken voor de start schriftelijk of per e-mail af wie de schoonmaakmiddelen en materialen levert en of deze bij de prijs zijn inbegrepen." : c.materials === "OPDRACHTNEMER" ? "Schoonmaakmiddelen, materialen en machines voor het afgesproken werk zijn bij de prijs inbegrepen." : "Opdrachtgever zorgt voor voldoende schoonmaakmiddelen en materialen. Deze zitten niet in de prijs.",
    FACTUUR_LID: een ? "Opdrachtnemer stuurt de factuur nadat het werk is uitgevoerd." : "Opdrachtnemer stuurt elke maand achteraf een factuur.", KLACHT_LID: part ? "Opdrachtgever meldt een klacht zo snel mogelijk, het liefst binnen 24 uur na de schoonmaakbeurt, per telefoon of e-mail." : "Opdrachtgever meldt een klacht binnen 24 uur na de schoonmaakbeurt, per telefoon of e-mail.",
    DUUR_LID: een ? "De overeenkomst geldt voor één opdracht en eindigt als het werk is uitgevoerd en betaald." : part ? `De overeenkomst begint op ${start} en geldt voor onbepaalde tijd.` : `De overeenkomst begint op ${start} en geldt voor één jaar. Daarna loopt zij door voor onbepaalde tijd.`,
    OPZEG_LID: een ? "" : part ? "Beide partijen mogen de overeenkomst opzeggen met een opzegtermijn van één maand. Opzeggen kan schriftelijk of per e-mail." : "Beide partijen kunnen schriftelijk of per e-mail opzeggen, met een opzegtermijn van drie maanden. Dat kan voor het eerst tegen het einde van het eerste jaar en daarna tegen het einde van elke kalendermaand.", BIJLAGE_TEKST: `Dit programma hoort bij de overeenkomst voor ${c.customer.name}.` };
  const flag: Record<string, boolean> = { ZAKELIJK: !part, CONSUMENT: part, BIJLAGE: prog.length > 0, DOORLOPEND: !een, ZAKDOOR: !part && !een }; const empty = new Set(Object.keys(v).filter((k) => v[k] === ""));
  return fillDocx("overeenkomst-sjabloon.docx", (t) => {
    const tb = [...t.matchAll(/<w:tbl>(?:(?!<w:tbl>).)*?<\/w:tbl>/gs)].find((m) => m[0].includes("{{R1}}"))!; let table = "";
    if (prog.length) { const row = tb[0].match(/<w:tr(?: [^>]*)?>.*?<\/w:tr>/gs)!.find((r) => r.includes("{{R1}}"))!; table = tb[0].replace(row, () => prog.map((p) => row.replace("{{R1}}", () => esc(p[0])).replace("{{R2}}", () => esc(p[1])).replace("{{R3}}", () => esc(p[2]))).join("")); }
    t = t.slice(0, tb.index) + table + t.slice(tb.index! + tb[0].length);
    t = t.replace(/<w:p(?: [^>]*)?>(?:(?!<\/w:p>).)*<\/w:p>/gs, (p) => { const x = wText(p); const f = /\{\{#(\w+)\}\}/.exec(x); if (f) { if (!flag[f[1]]) return ""; p = p.replace(f[0], ""); } const e = /^\{\{(\w+)\}\}$/.exec(x); return e && empty.has(e[1]) ? "" : p; });
    for (const [k, w] of Object.entries(v)) t = t.replaceAll(`{{${k}}}`, () => esc(w)); return t;
  });
}
let chain: Promise<unknown> = Promise.resolve();
/** Zet Word om naar PDF met LibreOffice. Resultaten worden versleuteld bewaard, zodat hetzelfde document maar één keer wordt omgezet. */
export async function docxToPdf(docx: Buffer): Promise<Buffer> {
  const z = await JSZip.loadAsync(docx); const h = createHash("sha256").update(await z.file("word/document.xml")!.async("string")).digest("hex"); const dir = join(dataDir(), "cache"), cached = join(dir, h + ".bin");
  try { return decryptBuf(await readFile(cached)); } catch { /* nog niet omgezet */ }
  const job = chain.then(async () => {
    const tmp = await mkdtemp(join(tmpdir(), "clean-doc-"));
    try {
      await writeFile(join(tmp, "doc.docx"), docx);
      await new Promise<void>((ok, no) => execFile(/*turbopackIgnore: true*/ process.env.SOFFICE ?? "soffice", [`-env:UserInstallation=file://${join(tmp, "profiel")}`, "--headless", "--norestore", "--convert-to", "pdf", "--outdir", tmp, join(tmp, "doc.docx")], { timeout: 90000, env: { ...process.env, HOME: tmp } }, (e) => (e ? no(e) : ok())));
      const pdf = await readFile(join(tmp, "doc.pdf")); await mkdir(dir, { recursive: true }); await writeFile(cached, encryptBuf(pdf)); return pdf;
    } catch (e) { console.error("PDF-omzetting", e); throw bad("De PDF kon niet worden gemaakt. Controleer of LibreOffice op de server is geïnstalleerd; het Word-bestand is wel beschikbaar."); } finally { await rm(tmp, { recursive: true, force: true }); }
  }); chain = job.catch(() => {}); return job;
}
export async function signatureCertificate(o: { title: string; number: string; party: string; signer: string; at: Date; ip: string | null; signature: string | null; docHash: string; extra?: string }) {
  const { doc, done } = pdfDoc(); pdfHead(doc, "Digitale ondertekening", o.number);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#13517C").text(o.title, 40, 110); doc.moveDown();
  const row = (l: string, v: string) => { const y = doc.y; doc.font("Helvetica").fontSize(10).fillColor("#5b6b7a").text(l, 40, y, { width: 150 }); doc.fillColor("#1c2b38").text(v, 195, y, { width: 350 }); doc.moveDown(0.6); doc.x = 40; };
  row("Partij", o.party); row("Ondertekend door", o.signer); row("Datum en tijd", new Intl.DateTimeFormat("nl-NL", { dateStyle: "long", timeStyle: "medium", timeZone: "Europe/Amsterdam" }).format(o.at)); row("IP-adres", o.ip ?? "onbekend"); row("Documentcode (SHA-256)", o.docHash); if (o.extra) row("Verklaring", o.extra);
  if (o.signature?.startsWith("data:image/png;base64,")) { doc.moveDown(); const y = doc.y; doc.roundedRect(40, y, 300, 120, 6).stroke("#cfd9e2"); try { doc.image(Buffer.from(o.signature.split(",")[1], "base64"), 50, y + 8, { fit: [280, 104] }); } catch { doc.text("Handtekening niet leesbaar", 50, y + 20); } doc.y = y + 130; }
  doc.font("Helvetica").fontSize(9).fillColor("#5b6b7a").text("Deze verklaring hoort bij het hierboven genoemde document. De documentcode verandert zodra het document wijzigt.", 40, doc.y + 10, { width: 500 }); pdfFoot(doc); doc.end(); return done;
}
