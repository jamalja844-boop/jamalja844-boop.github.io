import QR from "qrcode";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { calcInvoice, D, euro, getal } from "@/shared/calc";
import { ALL_LAYOUTS, cleanIban, DESIGN, epcPayload, type InvoiceDesign, palette, parseDesign, showIban, VERLEGD } from "@/shared/invoice";
import { assetPath } from "../export";
import { loadFile } from "../files";
import { nlDate, nlShort } from "../util";
import { CURRENT_PALETTE, type Doc, layout } from "./layouts";
import { type Images, toPdf, toSvg } from "./draw";
import type { Op } from "./canvas";

/** Uitvoering als één datum of als periode, bijvoorbeeld "1 t/m 31 december 2026". */
export function serviceLabel(a?: Date | string | null, b?: Date | string | null): string {
  if (!a) return ""; const x = new Date(a), y = b ? new Date(b) : x; if (+x === +y) return nlDate(x); const f = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat("nl-NL", { ...o, timeZone: "UTC" }).format(d); const jaar = x.getUTCFullYear() === y.getUTCFullYear(), maand = jaar && x.getUTCMonth() === y.getUTCMonth();
  return `${maand ? x.getUTCDate() : jaar ? f({ day: "numeric", month: "long" }, x) : nlDate(x)} t/m ${nlDate(y)}`;
}
/** QR-code als één vorm: aaneengesloten blokjes per rij, zodat er geen naden ontstaan bij het afdrukken. */
export function qrPath(text: string): { d: string; n: number } { const m = QR.create(text, { errorCorrectionLevel: "M" }).modules, n = m.size; let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; ) { if (!m.get(y, x)) { x++; continue; } let e = x; while (e < n && m.get(y, e)) e++; d += `M${x} ${y}h${e - x}v1h-${e - x}z`; x = e; } return { d, n }; }

export type Party = { company: any; customer: any };
/** Bedrijfs- en klantgegevens zoals ze op dat moment zijn. Dit wordt bij een definitieve factuur vastgelegd. */
export const partyOf = (company: any, c: any): Party => ({ company: { name: company.name, street: company.street, postcode: company.postcode, city: company.city, phone: company.phone, email: company.email, website: company.website, kvk: company.kvk, vat: company.vat, iban: cleanIban(company.iban) }, customer: { number: c.number, type: c.type, name: c.name, street: c.street, postcode: c.postcode, city: c.city, kvk: c.kvk, vat: c.vat, contact: c.contacts?.[0]?.name ?? null } });
export type Settings = InvoiceDesign;
const flat = (s?: string | null) => (s ?? "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
/** Zet een factuur om in de teksten die erop komen. Alle bedragen komen uit calcInvoice. */
export function toDoc(i: any, who: Party, st: Settings, logo: Doc["logo"], sample = false): Doc {
  const { company: co, customer: c } = who, credit = i.kind === "CREDIT", k = calcInvoice(i.lines, i.reverseCharge), show = st.show, iban = cleanIban(co.iban), number: string | null = i.number ?? null, zakelijk = c.type !== "PARTICULIER";
  const ref = number ? `${credit ? "Creditfactuur" : "Factuur"} ${number}` : "het factuurnummer", open = credit ? 0 : k.total; const pay = credit ? (i.creditOf?.number ? `Deze creditfactuur hoort bij factuur ${i.creditOf.number}${i.creditOf.date ? ` van ${nlDate(i.creditOf.date)}` : ""}.` : "Deze factuur is een creditfactuur.") : open <= 0 ? "Op deze factuur hoeft u niets te betalen." : `Wij verzoeken u het bedrag vóór ${nlDate(i.dueDate)} over te maken${iban ? ` op ${showIban(iban).replace(/ /g, "\u00a0")} t.n.v. ${co.name}` : ""}, onder vermelding van ${number ?? "het factuurnummer"}.`;
  const epc = number && !credit && show.qr ? epcPayload({ name: co.name, iban, amount: open, reference: ref }) : null;
  return {
    credit, title: credit ? "Creditfactuur" : "Factuur", number, sample, seller: { name: co.name, street: co.street ?? "", place: [co.postcode, co.city].filter(Boolean).join(" "), phone: show.phone ? co.phone ?? "" : "", email: show.email ? co.email ?? "" : "", website: show.website ? co.website ?? "" : "", kvk: co.kvk ?? "", vat: co.vat ?? "", iban },
    buyer: { name: c.name, contact: show.contact && zakelijk ? c.contact ?? "" : "", street: c.street ?? "", place: [c.postcode, c.city].filter(Boolean).join(" "), vat: c.vat ?? "", kvk: show.customerKvk && zakelijk ? c.kvk ?? "" : "" },
    date: nlShort(i.date), due: nlShort(i.dueDate), service: serviceLabel(i.serviceFrom, i.serviceTo), customerNumber: show.customerNumber ? c.number ?? "" : "", reference: show.reference ? flat(i.reference) : "", creditOf: i.creditOf?.number ?? "",
    lines: i.lines.map((l: any, n: number) => ({ text: flat(l.description), qty: `${getal(l.quantity)}${l.unit ? ` ${l.unit}` : ""}`, price: euro(l.unitPrice), vat: i.reverseCharge ? "Verlegd" : `${getal(l.vatRate)}%`, amount: euro(k.amounts[n]) })),
    sums: [["Subtotaal excl. btw", euro(k.subtotal)], ...k.vats.map((v): [string, string] => [i.reverseCharge ? `Verlegd ${getal(v.rate)}% over ${euro(v.base)}` : `Btw ${getal(v.rate)}% over ${euro(v.base)}`, euro(v.vat)])], total: [credit ? "Totaal credit" : "Totaal te betalen", euro(k.total)],
    reverse: i.reverseCharge ? `${VERLEGD}. Btw-id van de afnemer: ${c.vat ?? ""}` : "", notes: flat(i.notes), pay, footer: flat(st.footer), place: co.city ?? "", ref, qr: epc ? qrPath(epc) : null, logo,
  };
}
let std: Images | null = null;
async function stdLogos(): Promise<Images> { if (std) return std; const one = async (n: string) => { const o = await sharp(await readFile(assetPath(n))).resize({ width: 520 }).png({ compressionLevel: 9, palette: n === "logo.png" }).toBuffer({ resolveWithObject: true }); return { data: o.data, mime: "image/png", w: o.info.width, h: o.info.height }; }; return (std = { logo: await one("logo.png"), wit: await one("logo-wit.png") }); }
export async function logos(st: Settings): Promise<{ imgs: Images; logo: Doc["logo"] }> {
  if (!st.showLogo) return { imgs: {}, logo: null }; if (st.logo) { const data = await loadFile(st.logo), m = await sharp(data).metadata(); return { imgs: { logo: { data, mime: "image/png", w: m.width!, h: m.height! } }, logo: { key: "logo", white: null, ratio: m.width! / m.height! } }; }
  const imgs = await stdLogos(); return { imgs, logo: { key: "logo", white: "wit", ratio: imgs.logo.w / imgs.logo.h, whiteRatio: imgs.wit.w / imgs.wit.h } };
}
export type Chosen = { layout: string; color: string };
/** Kiest het ontwerp: eerst van de factuur zelf, dan van de klant, dan de standaard. */
export const chosen = (st: Settings, ...keys: (string | null | undefined)[]) => { for (const k of keys) { const p = parseDesign(k); if (p && (p.color !== "eigen" || st.accent)) return p; } return { layout: st.layout, color: st.color === "eigen" && !st.accent ? "huis" as const : st.color }; };
export const withDefaults = (s: any): Settings => ({ ...DESIGN, ...s, show: { ...DESIGN.show, ...(s?.show ?? {}) } });
export async function compose(i: any, who: Party, st: Settings, key: ReturnType<typeof chosen>, sample = false): Promise<{ pages: Op[][]; imgs: Images; doc: Doc }> {
  const { imgs, logo } = await logos(st), doc = toDoc(i, who, st, logo, sample), info = ALL_LAYOUTS.find((l) => l.key === key.layout)!; const pal = key.layout === "huidig" ? CURRENT_PALETTE : palette(key.color, st.accent);
  return { pages: layout(key.layout, doc, pal, st.font && key.layout !== "huidig" ? st.font : info.font), imgs, doc };
}
export const pdfOf = (x: { pages: Op[][]; imgs: Images; doc: Doc }) => toPdf(x.pages, x.imgs, { title: `${x.doc.title} ${x.doc.number ?? "concept"}`, author: x.doc.seller.name, subject: `${x.doc.title} voor ${x.doc.buyer.name}` });
export const svgOf = (x: { pages: Op[][]; imgs: Images; doc: Doc }) => x.pages.map((p, n) => toSvg(p, x.imgs, `${x.doc.title} ${x.doc.number ?? "concept"}, pagina ${n + 1} van ${x.pages.length}`));
export const amountOf = (i: any) => D(i.total).minus(D(i.paid)).toNumber();
