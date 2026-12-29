import jsQR from "jsqr";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { calcInvoice, euro } from "@/shared/calc";
import { COLORS, contrast, DESIGN, epcPayload, ownPalette, parseDesign, validIban, validVat } from "@/shared/invoice";
import { COMPANY } from "@/shared/constants";
import { widthOf, fontPath } from "@/server/invoice/canvas";
import { CASES, IBAN, KEYS, make, NR, pdfPng, pdfText } from "./factuur";
import { execFileSync } from "node:child_process";

const read = async (img: Buffer) => { const { data, info } = await sharp(img).flatten({ background: "#fff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null; };
const one = CASES["9% en 21%"]; const payload = (total: number) => ["BCD", "002", "1", "SCT", "", COMPANY.name, IBAN, `EUR${total.toFixed(2)}`, "", "", `Factuur ${NR}`].join("\n");
const ONE = KEYS.filter((k) => k.color === "huis"), DARK = KEYS.filter((k) => k.color === "wijnrood");

describe("betaal-QR", () => {
  it.each(ONE.map((k) => [k.layout, k] as const))("%s: is terug te lezen uit de PDF en het voorbeeld, met IBAN, bedrag en factuurnummer", async (_, k) => { const { pdf, svg, k: som, x } = await make(one, k); const want = payload(som.total); expect(await read(pdfPng(pdf, x.pages.length, 200))).toBe(want); expect(await read(await sharp(Buffer.from(svg.at(-1)!), { density: 200 }).png().toBuffer())).toBe(want); });
  it.each(DARK.map((k) => [k.layout, k] as const))("%s: blijft leesbaar in zwart-wit", async (_, k) => { const { pdf, k: som, x } = await make(one, k); expect(await read(await sharp(pdfPng(pdf, x.pages.length, 200)).grayscale().png().toBuffer())).toBe(payload(som.total)); });
  it("houdt zich aan de EPC-regels", () => { const p = epcPayload({ name: "A".repeat(90), iban: "nl91 abna 0417 1643 00", amount: 0.1 + 0.2, reference: "Factuur 1\nregel" })!.split("\n"); expect(p).toEqual(["BCD", "002", "1", "SCT", "", "A".repeat(70), IBAN, "EUR0.30", "", "", "Factuur 1 regel"]); for (const o of [{ iban: "" }, { iban: "NL91ABNA0417164301" }, { amount: 0 }, { amount: -5 }]) expect(epcPayload({ name: "A", iban: IBAN, amount: 1, reference: "x", ...o })).toBeNull(); });
  it("toont zonder IBAN, op een concept en als het uit staat geen QR", async () => { const k = KEYS[1]; const zonder = await make({ ...one }, k, { number: null }); expect(zonder.x.doc.qr).toBeNull(); expect((await make(one, k, {}, { show: { ...DESIGN.show, qr: false } })).x.doc.qr).toBeNull(); expect(pdfText(zonder.pdf)).toContain("Concept, niet geldig als factuur"); });
});
describe("leesbaarheid", () => {
  it("heeft in elke kleur genoeg contrast, ook in zwart-wit", () => { for (const c of COLORS) { expect(contrast(c.main, "#ffffff"), `${c.key} accent`).toBeGreaterThanOrEqual(4.5); expect(contrast(c.dark, "#ffffff"), `${c.key} donker`).toBeGreaterThanOrEqual(7); expect(contrast(c.dark, c.tint), `${c.key} op licht vlak`).toBeGreaterThanOrEqual(7); expect(contrast(c.tint, c.dark), `${c.key} licht op donker`).toBeGreaterThanOrEqual(7); } });
  it("maakt een te lichte eigen kleur donkerder", () => { for (const a of ["#ffff00", "#00ffcc", "#ffffff", "#000000", "#ff0000", "#1668b8"]) { const p = ownPalette(a); expect(contrast(p.main, "#ffffff"), a).toBeGreaterThanOrEqual(4.5); expect(contrast(p.dark, "#ffffff"), a).toBeGreaterThanOrEqual(7); expect(contrast(p.dark, p.tint), a).toBeGreaterThanOrEqual(7); } });
  it("sluit alle lettertypen in, ook voor € en letters met accenten", async () => { for (const k of ONE) { const { pdf } = await make(CASES["lange namen"], k); const f = execFileSync("pdffonts", ["-"], { input: pdf }).toString().split("\n").slice(2).filter(Boolean); expect(f.length, k.layout).toBeGreaterThan(0); for (const l of f) expect(l, k.layout).toMatch(/\s+yes\s+yes\s+yes\s+\d+\s+\d+\s*$/); const t = pdfText(pdf, false).replace(/\s+/g, ""); for (const s of ["ŁódźŞişli".replace("Ş", "-Ş"), "€5korting", "coördinatie", "'tGoudenHoeckje"]) expect(t.replace(/-/g, ""), `${k.layout}: ${s}`).toContain(s.replace(/-/g, "")); } });
  it("tekent voorbeeld en PDF op dezelfde plek", async () => {
    // Elk stuk tekst uit het voorbeeld staat in de PDF op dezelfde plaats, op minder dan een halve punt nauwkeurig.
    for (const k of ONE) { const { x, pdf, svg } = await make(CASES["9% en 21%"], k); const html = execFileSync("pdftotext", ["-bbox", "-", "-"], { input: pdf }).toString(), words = [...html.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x: +m[1], y: +m[2], y2: +m[4], s: m[5].replace(/&amp;/g, "&").replace(/&apos;/g, "'") })); let n = 0;
      for (const o of x.pages[0] as any[]) { if (o.t !== "text" || !o.s.trim()) continue; const first = o.s.trim().split(/\s+/)[0]; const w = words.filter((q) => q.s === first && Math.abs(q.x - o.x) < 0.5 && o.y > q.y - 1 && o.y < q.y2 + 1); expect(w.length, `${k.layout}: "${o.s}" op ${o.x}, ${o.y}`).toBeGreaterThan(0); n++; } expect(n, k.layout).toBeGreaterThan(25);
      // En het beeld zelf: alleen de randen van letters verschillen, door de manier van afronden.
      const [a, b] = await Promise.all([pdfPng(pdf, 1, 72), sharp(Buffer.from(svg[0]), { density: 96 }).png().toBuffer()].map(async (y) => sharp(await y).flatten({ background: "#fff" }).grayscale().resize(149, 210, { fit: "fill" }).raw().toBuffer())); expect(a.reduce((q, v, i) => q + Math.abs(v - b[i]), 0) / a.length, k.layout).toBeLessThan(2.5); }
  });
});
describe("hulpfuncties", () => {
  it("kent alleen echte ontwerpen", () => { expect(parseDesign("modern-groen")).toEqual({ layout: "modern", color: "groen" }); for (const x of ["", "modern", "modern-roze", "x-huis", "../etc", null]) expect(parseDesign(x)).toBeNull(); });
  it("controleert IBAN en btw-id", () => { expect(validIban("NL91 ABNA 0417 1643 00")).toBe(true); expect(validIban("DE89370400440532013000")).toBe(true); for (const x of ["NL91ABNA0417164301", "NL91", "", null]) expect(validIban(x)).toBe(false); expect(validVat("NL863862299B01")).toBe(true); expect(validVat("BE 0123.456.789")).toBe(true); for (const x of ["NL123", "863862299B01", "", null]) expect(validVat(x)).toBe(false); });
  it("rekent bij btw verlegd geen btw, maar houdt het bedrag per tarief", () => { const l = [{ quantity: 2, unitPrice: 50, vatRate: 21 }, { quantity: 1, unitPrice: 10, vatRate: 9 }]; const a = calcInvoice(l), b = calcInvoice(l, true); expect(a.total).toBe(131.9); expect(b).toMatchObject({ subtotal: 110, vat: 0, total: 110 }); expect(b.vats.map((v) => [v.rate, v.base, v.vat])).toEqual(a.vats.map((v) => [v.rate, v.base, 0])); expect(euro(b.vat)).toContain("0,00"); });
  it("meet tekst met de letters die in de PDF staan", () => { expect(fontPath("arimo-400")).toContain("arimo-400.ttf"); expect(widthOf("iiii", "arimo-400", 10)).toBeLessThan(widthOf("MMMM", "arimo-400", 10)); });
});
