// Gedeelde voorbeelden voor de factuurtests. Namen, nummers en het IBAN zijn verzonnen of officiële testnummers.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import { calcInvoice, euro, getal } from "@/shared/calc";
import { COLORS, type ColorKey, LAYOUTS, type LayoutKey } from "@/shared/invoice";
import { COMPANY } from "@/shared/constants";
import { compose, partyOf, pdfOf, svgOf, withDefaults } from "@/server/invoice/model";
import { PH, PW } from "@/server/invoice/canvas";

export const day = (s: string) => new Date(s + "T00:00:00Z"); export const IBAN = "NL91ABNA0417164300";
export const KEYS: { layout: LayoutKey; color: ColorKey }[] = [{ layout: "huidig", color: "huis" }, ...LAYOUTS.flatMap((l) => COLORS.map((c) => ({ layout: l.key, color: c.key })))];
const klant = { number: "K00012", type: "ZAKELIJK", name: "Testklant De Linde B.V.", street: "Dorpsstraat 12", postcode: "3701 HA", city: "Zeist", kvk: "12345678", vat: "NL001234567B01", contacts: [{ name: "mevrouw C. de Vries" }] };
const uur = (description: string, quantity: number, unitPrice: number, vatRate = 21) => ({ description, quantity, unit: "uur", unitPrice, vatRate });
const LONG = "dieptereiniging van de keuken en de kantine, met ontvetten van de afzuigkap, de tegelwanden en de vloer, volgens afspraak met de facilitair beheerder";
export type Case = { lines: any[]; kind?: string; reverseCharge?: boolean; creditOf?: any; klant?: any; reference?: string; notes?: string };
export const CASES: Record<string, Case> = {
  "1 regel": { lines: [uur("Schoonmaak kantoorpand", 22, 31)] },
  "40 regels": { lines: Array.from({ length: 40 }, (_, i) => uur(i % 7 === 3 ? `Regel ${i + 1}: ${LONG}` : `Regel ${i + 1}: schoonmaak week ${i + 1}`, 1 + (i % 5) + (i % 3) * 0.25, 31 + i / 100, i % 4 ? 21 : 9)), notes: "Dit is een opmerking op de factuur." },
  "lange namen": { lines: [uur(`Schoonmaak € 5 korting, ${LONG}`, 2, 31), { description: "Hoogwerkerverhuurovereenkomstvoorbereidingswerkzaamhedencoördinatie", quantity: 1, unitPrice: 98765.43, vatRate: 21 }], reference: "PO-2026-000000123456789-ABCDEFGHIJ", klant: { name: "Vereniging van Eigenaars Appartementencomplex 't Gouden Hoeckje aan de Oudegracht 128 tot en met 256 te Utrecht", street: "Burgemeester Reigerlaan van Voorthuizen 1234-bis", contacts: [{ name: "de heer mr. dr. J.W.F. van Oranje-Nassau tot Łódź-Şişli" }] } },
  "9% en 21%": { lines: [uur("Schoonmaak kantoor", 7.5, 31.35), uur("Schoonmaak woning, laag tarief", 3, 31.05, 9), { description: "Toeslag parkeren", quantity: 1, unitPrice: 7.13, vatRate: 21 }] },
  creditfactuur: { kind: "CREDIT", creditOf: { number: "TEST0046", date: day("2026-11-30") }, lines: [uur("Schoonmaak kantoor", -22, 31), uur("Schoonmaak woning", -3, 31, 9)] },
  "btw verlegd": { reverseCharge: true, lines: [uur("Schoonmaak bouwplaats, onderaanneming", 40, 31), uur("Laag tarief", 2, 31, 9)] },
};
export const NR = "TEST0047";
export async function make(c: Case, key: (typeof KEYS)[number], over: any = {}, st: any = {}) {
  const k = calcInvoice(c.lines, c.reverseCharge); const x = await compose({ kind: "FACTUUR", number: NR, date: day("2026-12-29"), dueDate: day("2027-01-28"), serviceFrom: day("2026-12-01"), serviceTo: day("2026-12-31"), reference: "Inkooporder 4711", notes: "", paid: 0, ...c, total: k.total, ...over }, partyOf({ ...COMPANY, iban: IBAN }, { ...klant, ...c.klant }), withDefaults(st), key); return { x, k, svg: svgOf(x), pdf: await pdfOf(x) };
}
/** Leest de tekst terug uit de PDF, met pdftotext uit poppler. */
export function pdfText(pdf: Buffer, layout = true): string { return execFileSync("pdftotext", [...(layout ? ["-layout"] : []), "-", "-"], { input: pdf, maxBuffer: 1 << 26 }).toString("utf8").replace(/\u00a0/g, " "); }
export function pdfPng(pdf: Buffer, page = 1, dpi = 150): Buffer { const d = mkdtempSync(join(tmpdir(), "pdf-")); try { writeFileSync(join(d, "a.pdf"), pdf); execFileSync("pdftoppm", ["-png", "-r", String(dpi), "-f", String(page), "-l", String(page), "-singlefile", join(d, "a.pdf"), join(d, "a")]); return readFileSync(join(d, "a.png")); } finally { rmSync(d, { recursive: true, force: true }); } }
const flat = (s: string) => s.replace(/\s+/g, " ");
/** Controleert één ontwerp: alles staat erop, niets valt van de pagina en elk bedrag is gelijk aan calcInvoice. */
export async function check(name: string, key: (typeof KEYS)[number]) {
  const c = CASES[name], { x, k, svg, pdf } = await make(c, key), id = `${key.layout}-${key.color}, ${name}`, txt = pdfText(pdf), one = flat(txt), raw = flat(pdfText(pdf, false)), naked = (s: string) => s.replace(/\s+/g, "");
  // Zelfde aantal pagina's en dezelfde tekenopdrachten voor voorbeeld en PDF.
  expect(svg.length, id).toBe(x.pages.length); expect((txt.match(/\f/g) ?? []).length, id).toBe(x.pages.length);
  for (const ops of x.pages) for (const o of ops as any[]) { if (o.t === "text" || o.s !== undefined) { expect(o.x, `${id}: ${o.s}`).toBeGreaterThanOrEqual(0); expect(o.y, `${id}: ${o.s}`).toBeLessThan(PH - 5); } }
  // Verplichte gegevens volgens de Belastingdienst.
  for (const s of [COMPANY.name, COMPANY.street, COMPANY.kvk, COMPANY.vat, "29-12-2026"]) expect(naked(raw), `${id}: ${s}`).toContain(naked(s)); for (const s of [c.klant?.name ?? klant.name, c.klant?.street ?? klant.street, "3701 HA Zeist"]) expect(naked(raw).replace(/-/g, ""), `${id}: ${s}`).toContain(naked(s).replace(/-/g, "")); expect(one, id).toContain(NR); expect(naked(raw), id).toContain(naked("1 t/m 31 december 2026"));
  // Alle regels, met aantal en bedrag, precies één keer.
  c.lines.forEach((l, i) => { const first = flat(l.description).split(/[ ,]/).slice(0, 2).join(" "); if (first.length < 40) expect(one, `${id}: ${first}`).toContain(first); if (c.lines.length === 40) expect((raw.match(new RegExp(`Regel ${i + 1}:`, "g")) ?? []).length, `${id}: regel ${i + 1}`).toBe(1); expect(one, `${id}: bedrag regel ${i + 1}`).toContain(euro(k.amounts[i]).replace(/\u00a0/g, " ")); });
  if (name === "40 regels") for (const m of txt.matchAll(/Regel (\d+):[^\n]*?€\s*([\d.,-]+)\s*\n/g)) expect(m[2], `${id}: bedrag achter regel ${m[1]}`).toBe(euro(k.amounts[Number(m[1]) - 1]).replace(/[^\d.,-]/g, ""));
  // Totalen: exact de uitkomst van calcInvoice.
  const sum = (label: RegExp) => { const m = [...txt.matchAll(new RegExp(label.source + "[^\\n]*?(-?€?\\s?-?[\\d.]+,\\d\\d)\\s*$", "gm"))].at(-1); return m?.[1]?.replace(/[^\d,-]/g, "").replace(",", "."); };
  expect(sum(/Subtotaal excl\. btw/), id).toBe(k.subtotal.toFixed(2)); for (const v of k.vats) { const L = c.reverseCharge ? new RegExp(`Verlegd ${getal(v.rate)}% over`) : new RegExp(`Btw ${getal(v.rate)}% over`); expect(sum(L), `${id}: btw ${v.rate}`).toBe(v.vat.toFixed(2)); expect(one, id).toContain(`over ${euro(v.base).replace(/\u00a0/g, " ")}`); } expect(one, `${id}: totaal`).toContain(euro(k.total).replace(/\u00a0/g, " "));
  if (c.reverseCharge) { expect(k.vat).toBe(0); expect(k.total).toBe(k.subtotal); expect(naked(raw), id).toContain(naked("Btw verlegd. Btw-id van de afnemer: NL001234567B01")); expect(one, id).not.toMatch(/Btw (9|21)% over/); }
  if (c.kind === "CREDIT") { expect(one, id).toContain("Creditfactuur"); expect(naked(raw), id).toContain(naked("hoort bij factuur TEST0046")); expect(k.total).toBeLessThan(0); expect(x.doc.qr, id).toBeNull(); } else expect(x.doc.qr, id).toBeTruthy();
}
