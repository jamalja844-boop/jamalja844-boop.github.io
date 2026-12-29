import { readFileSync } from "node:fs";
import { create } from "fontkit";
import { assetPath } from "../export";
import type { InvoiceFont, Palette } from "@/shared/invoice";
// Het tekenvel van de factuur. Alles krijgt hier een vaste plek (in punten, linksboven is 0,0). Daarna tekent draw.ts dezelfde
// onderdelen als PDF en als voorbeeld op het scherm. Daardoor zijn die twee altijd gelijk.
export const PW = 595.28, PH = 841.89;
export type Weight = "n" | "b" | "t"; // gewoon, vet, titel
export type FontFile = "instrument-sans-400" | "instrument-sans-600" | "bricolage-grotesque-600" | "arimo-400" | "arimo-700" | "source-serif-4-400" | "source-serif-4-600" | "libre-franklin-400" | "libre-franklin-600";
const FAMILY: Record<InvoiceFont, Record<Weight, FontFile>> = {
  instrument: { n: "instrument-sans-400", b: "instrument-sans-600", t: "bricolage-grotesque-600" }, arimo: { n: "arimo-400", b: "arimo-700", t: "arimo-700" },
  schreef: { n: "source-serif-4-400", b: "source-serif-4-600", t: "source-serif-4-600" }, franklin: { n: "libre-franklin-400", b: "libre-franklin-600", t: "libre-franklin-600" },
};
export type Op =
  | { t: "text"; x: number; y: number; s: string; f: FontFile; z: number; c: string; w: number; tn?: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number; c: string; r?: number }
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; c: string; w: number; dash?: number }
  | { t: "box"; x: number; y: number; w: number; h: number; c: string; lw: number; r?: number }
  | { t: "img"; x: number; y: number; w: number; h: number; k: string }
  | { t: "path"; d: string; x: number; y: number; k: number; c: string; w: number; h: number };
const fonts = new Map<FontFile, any>();
export const fontPath = (f: FontFile) => assetPath(`fonts/factuur/${f}.ttf`);
export function font(f: FontFile) { let x = fonts.get(f); if (!x) { x = create(readFileSync(fontPath(f))); fonts.set(f, x); } return x; }
export const features = (tn?: boolean) => (tn ? ["kern", "liga", "tnum"] : ["kern", "liga"]);
const widths = new Map<string, number>();
export function widthOf(s: string, f: FontFile, z: number, tn = false) { s = s.replace(/\u00a0/g, " "); const k = `${f}|${tn ? 1 : 0}|${s}`; let w = widths.get(k); if (w === undefined) { const x = font(f); w = x.layout(s, features(tn)).advanceWidth / x.unitsPerEm; if (widths.size > 20000) widths.clear(); widths.set(k, w!); } return w! * z; }
/** Tekens die geen enkel lettertype op de factuur kent, zoals emoji. Die worden weggelaten en gemeld. */
export const unprintable = (s: string) => [...new Set([...s.normalize("NFC")].filter((ch) => !/\s/.test(ch) && !font("arimo-400").hasGlyphForCodePoint(ch.codePointAt(0)!) || !/\s/.test(ch) && !font("instrument-sans-400").hasGlyphForCodePoint(ch.codePointAt(0)!)))];
const tidy = (s: string, f: FontFile) => [...s.normalize("NFC").replace(/\t/g, " ").replace(/\u202f/g, "\u00a0").replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\ufe0f]/g, "")].filter((ch) => ch === "\n" || ch === " " || ch === "\u00a0" || font(f).hasGlyphForCodePoint(ch.codePointAt(0)!)).join("");

export type TextOpt = { w?: number; a?: "l" | "r" | "c"; z?: number; f?: Weight; c?: string; lead?: number; tn?: boolean; max?: number; fit?: boolean };
export class Sheet {
  pages: Op[][] = []; ops: Op[] = []; y = 0; fam: Record<Weight, FontFile>;
  /** Kleur van gewone tekst en van bijschriften; beide donker genoeg voor zwart-witafdrukken. */
  ink = "#1c2b38"; soft = "#52616e";
  constructor(public p: Palette, ff: InvoiceFont, private onPage: (s: Sheet, first: boolean) => void) { this.fam = FAMILY[ff]; }
  next() { this.ops = []; this.pages.push(this.ops); this.onPage(this, this.pages.length === 1); }
  file(f: Weight = "n") { return this.fam[f]; }
  width(s: string, o: TextOpt = {}) { return widthOf(tidy(s, this.file(o.f)), this.file(o.f), o.z ?? 9, o.tn); }
  /** Breekt tekst af op woorden. Een woord dat zelf te breed is, zoals een lang e-mailadres, wordt op tekens afgebroken. */
  wrap(s: string, w: number, o: TextOpt = {}): string[] {
    const f = this.file(o.f), z = o.z ?? 9, W = (x: string) => widthOf(x, f, z, o.tn), out: string[] = [];
    for (const par of tidy(s, f).split("\n")) { let cur = ""; for (let word of par.split(" ")) { if (!word) continue; const t = cur ? cur + " " + word : word; if (W(t) <= w) { cur = t; continue; } if (cur) { out.push(cur); cur = ""; } while (W(word) > w && word.length > 1) { let n = word.length - 1; while (n > 1 && W(word.slice(0, n)) > w) n--; const cut = word.slice(0, n).search(/[-/@.][^-/@.]*$/); if (cut > 2 && cut + 1 < n) n = cut + 1; out.push(word.slice(0, n)); word = word.slice(n); } cur = word; } out.push(cur); }
    while (out.length > 1 && !out[out.length - 1]) out.pop(); return out;
  }
  height(s: string, w: number, o: TextOpt = {}) { return s ? Math.min(this.wrap(s, w, o).length, o.max ?? 1e9) * (o.z ?? 9) * (o.lead ?? 1.38) : 0; }
  /** Zet tekst neer vanaf de bovenkant `y` en geeft de onderkant terug. */
  text(s: string | null | undefined, x: number, y: number, o: TextOpt = {}): number {
    if (!s) return y; const f = this.file(o.f), lead = o.lead ?? 1.38, F = font(f); let z = o.z ?? 9, ls = o.w && !o.fit ? this.wrap(s, o.w, o) : [tidy(s, f).replace(/\n/g, " ")];
    if (o.fit && o.w) while (z > 6.5 && widthOf(ls[0], f, z, o.tn) > o.w) z -= 0.25;
    if (o.max && ls.length > o.max) { ls = ls.slice(0, o.max); ls[o.max - 1] = ls[o.max - 1].replace(/.$/, "…"); }
    const asc = F.ascent / F.unitsPerEm, desc = -F.descent / F.unitsPerEm, H = (o.z ?? 9) * lead;
    for (const l of ls) { if (l) { const w = widthOf(l, f, z, o.tn); this.ops.push({ t: "text", x: o.a === "r" ? x + (o.w ?? 0) - w : o.a === "c" ? x + ((o.w ?? 0) - w) / 2 : x, y: y + (H - (asc + desc) * z) / 2 + asc * z, s: l.replace(/\u00a0/g, " "), f, z, c: o.c ?? this.ink, w, tn: o.tn }); } y += H; }
    return y;
  }
  rect(x: number, y: number, w: number, h: number, c: string, r = 0) { this.ops.push({ t: "rect", x, y, w, h, c, r }); }
  box(x: number, y: number, w: number, h: number, c: string, lw = 0.7, r = 0) { this.ops.push({ t: "box", x, y, w, h, c, lw, r }); }
  hr(x: number, y: number, w: number, c = this.p.line, lw = 0.6, dash?: number) { this.ops.push({ t: "line", x1: x, y1: y, x2: x + w, y2: y, c, w: lw, dash }); }
  vr(x: number, y: number, h: number, c = this.p.line, lw = 0.6) { this.ops.push({ t: "line", x1: x, y1: y, x2: x, y2: y + h, c, w: lw }); }
  img(k: string, x: number, y: number, w: number, h: number) { this.ops.push({ t: "img", x, y, w, h, k }); }
  /** Meet hoe hoog een onderdeel wordt, zonder het te tekenen. */
  measure(fn: () => number, from = 0) { const o = this.ops; this.ops = []; const y = this.y; this.y = from; try { return fn() - from; } finally { this.ops = o; this.y = y; } }
}
