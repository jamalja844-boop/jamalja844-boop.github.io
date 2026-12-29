import { type InvoiceFont, type LayoutKey, type Palette, showIban } from "@/shared/invoice";
import { PH, PW, Sheet, type TextOpt } from "./canvas";
/** Alles wat op de factuur komt, al opgemaakt als tekst. */
export type Line = { text: string; qty: string; price: string; vat: string; amount: string };
export type Doc = {
  credit: boolean; title: string; number: string | null; sample?: boolean;
  seller: { name: string; street: string; place: string; phone: string; email: string; website: string; kvk: string; vat: string; iban: string };
  buyer: { name: string; contact: string; street: string; place: string; vat: string; kvk: string };
  date: string; due: string; service: string; customerNumber: string; reference: string; creditOf: string;
  lines: Line[]; sums: [string, string][]; total: [string, string]; reverse: string; notes: string; pay: string; footer: string; place: string; ref: string;
  qr: { d: string; n: number } | null; logo: { key: string; white: string | null; ratio: number; whiteRatio?: number } | null;
};
type C = { s: Sheet; d: Doc; p: Palette };
type Table = { x: number; w: number; z?: number; pad?: number; lead?: number; bottom: number; cols?: [number, number, number, number]; head: "vlak" | "licht" | "lijn" | "tekst" | "zwaar" | "nu"; row?: "lijn" | "om" | "niets"; vlines?: boolean; gap?: number; radius?: number; strong?: boolean };
const WHITE = "#ffffff";
const no = (d: Doc) => d.number ?? "Concept";
const contact = (d: Doc) => [d.seller.phone, d.seller.email, d.seller.website].filter(Boolean);
const legal = (d: Doc) => [d.seller.kvk && `KvK ${d.seller.kvk}`, d.seller.vat && `Btw-id ${d.seller.vat}`, d.seller.iban && `IBAN ${showIban(d.seller.iban)}`].filter(Boolean) as string[];
const from = (d: Doc) => [d.seller.street, d.seller.place].filter(Boolean);
const buyerLines = (d: Doc) => [d.buyer.contact && `T.a.v. ${d.buyer.contact}`, d.buyer.street, d.buyer.place, d.buyer.kvk && `KvK ${d.buyer.kvk}`, d.buyer.vat && `Btw-id ${d.buyer.vat}`].filter(Boolean).join("\n");
const meta = (d: Doc, num = true): [string, string][] => ([num && [d.credit ? "Creditnummer" : "Factuurnummer", no(d)], ["Factuurdatum", d.date], d.credit ? d.creditOf && ["Bij factuur", d.creditOf] : ["Vervaldatum", d.due], d.service && ["Uitvoering", d.service], d.customerNumber && ["Klantnummer", d.customerNumber], d.reference && ["Uw kenmerk", d.reference]] as ([string, string] | false | "")[]).filter(Boolean) as [string, string][];

function logo({ s, d }: C, x: number, y: number, w: number, h: number, o: { a?: "l" | "r" | "c"; white?: boolean } = {}): number {
  if (!d.logo) { const lines = Math.min(2, s.wrap(d.seller.name, w, { f: "t", z: 15 }).length); s.text(d.seller.name, x, y, { w, f: "t", z: 15, lead: 1.15, max: 2, a: o.a, c: o.white ? WHITE : s.p.dark }); return y + lines * 17.25; }
  const q = (o.white && d.logo.whiteRatio) || d.logo.ratio; let H = h, W = h * q; if (W > w) { W = w; H = w / q; } const X = o.a === "r" ? x + w - W : o.a === "c" ? x + (w - W) / 2 : x; const plate = o.white && !d.logo.white; if (plate) s.rect(X - 7, y - 6, W + 14, H + 12, WHITE, 5); s.img(o.white && d.logo.white ? d.logo.white : d.logo.key, X, y, W, H); return y + H;
}
function buyer({ s, d }: C, x: number, y: number, w: number, o: { label?: string; z?: number; nameZ?: number; lead?: number } = {}): number { const z = o.z ?? 9; if (o.label) y = s.text(o.label, x, y, { z: 8, c: s.soft, w }) + 1.5; y = s.text(d.buyer.name, x, y, { w, f: "b", z: o.nameZ ?? z + 1.5, lead: 1.25 }) + 1; return s.text(buyerLines(d), x, y, { w, z, lead: o.lead ?? 1.42 }); }
/** Bijschrift links, waarde rechts daarvan. */
function pairs({ s }: C, list: [string, string][], x: number, y: number, w: number, lw: number, o: TextOpt & { gap?: number; right?: boolean; lc?: string } = {}): number { const z = o.z ?? 9; for (const [l, v] of list) { s.text(l, x, y, { z, c: o.lc ?? s.soft, w: lw - 6 }); y = Math.max(y + z * 1.38, s.text(v, x + lw, y, { w: w - lw, z, f: "b", a: o.right ? "r" : "l", c: o.c })) + (o.gap ?? 2.2); } return y; }
/** Bijschrift boven waarde, naast elkaar. Een lange waarde krijgt een bredere kolom. */
function columns({ s }: C, list: [string, string][], x: number, y: number, w: number, o: { z?: number; c?: string; lc?: string; gap?: number } = {}): number { const g = o.gap ?? 14, z = o.z ?? 9.5, room = w - g * (list.length - 1), nat = list.map(([l, v]) => Math.max(s.width(l, { z: 8 }), s.width(v, { z, f: "b" })) + 2), rest = room - nat.reduce((q, n) => q + n, 0), W = nat.map((n) => (rest >= 0 ? n + rest / list.length : room / list.length)); let b = y; list.forEach(([l, v], i) => { const cw = W[i], X = x + W.slice(0, i).reduce((q, n) => q + n + g, 0); const t = s.text(l, X, y, { w: cw, z: 8, c: o.lc ?? s.soft, fit: true }) + 1; b = Math.max(b, s.text(v, X, t, { w: cw, z, f: "b", c: o.c, lead: 1.28 })); }); return b; }
function qr({ s, d }: C, x: number, y: number, size: number, plate = false): boolean { if (!d.qr) return false; const k = size / (d.qr.n + 8); if (plate) s.rect(x, y, size, size, WHITE, 4); s.ops.push({ t: "path", d: d.qr.d, x: x + (plate ? 4 * k : 0), y: y + (plate ? 4 * k : 0), k, c: "#000000", w: size - 8 * k, h: size - 8 * k }); return true; }
const SCAN = "Scan met uw bank-app";

function table({ s, d, p }: C, t: Table, end: (y: number) => number) {
  const z = t.z ?? 9, pad = t.pad ?? 4.5, lead = t.lead ?? 1.34, [q, pr, v, a] = t.cols ?? [60, 72, 46, 82], g = t.gap ?? 10, side = t.head === "vlak" || t.head === "licht" || t.vlines ? 8 : t.row === "om" ? 6 : 0;
  const dw = t.w - q - pr - v - a - 2 * side - (t.vlines ? 0 : g), X = [t.x + side, t.x + t.w - side - a - v - pr - q, t.x + t.w - side - a - v - pr, t.x + t.w - side - a - v, t.x + t.w - side - a], W = [dw - (t.vlines ? 6 : 0), q - (t.vlines ? 6 : 2), pr - (t.vlines ? 6 : 2), v - (t.vlines ? 6 : 2), a];
  const cuts = [1, 2, 3, 4].map((i) => X[i] - (t.vlines ? 0 : 0)); let top = 0, n = 0;
  const cells = (y: number, vals: string[], o: TextOpt, first = true) => vals.forEach((x, i) => { if (first || i === 0) s.text(x, X[i], y, { ...o, w: W[i], a: i ? "r" : "l", fit: i > 0, tn: i > 0 && !o.f }); });
  const head = () => { const hz = Math.max(8, z - 0.5), h = hz * 1.38 + (t.head === "vlak" ? 10 : t.head === "licht" ? 10 : 6); top = s.y; if (t.head === "zwaar") { s.hr(t.x, s.y, t.w, p.dark, 1.8); s.y += 4; } if (t.head === "vlak") s.rect(t.x, s.y, t.w, h, p.dark, t.radius); if (t.head === "licht") s.rect(t.x, s.y, t.w, h, p.tint, t.radius);
    cells(s.y + (t.head === "vlak" || t.head === "licht" ? 5 : 2), ["Omschrijving", "Aantal", "Prijs", "Btw", "Bedrag"], { z: hz, f: t.head === "tekst" ? "n" : "b", c: t.head === "vlak" ? WHITE : t.head === "tekst" ? s.soft : t.head === "zwaar" ? p.dark : p.dark }); s.y += h; if (t.head === "lijn" || t.head === "nu") s.hr(t.x, s.y, t.w, p.dark, t.head === "nu" ? 1 : 0.8); if (t.head === "zwaar") s.hr(t.x, s.y, t.w, p.dark, 0.7); s.y += t.vlines || t.row === "om" ? 0 : 3; n = 0; };
  const close = () => { if (!t.vlines) return; s.box(t.x, top, t.w, s.y - top, p.line, 0.7); for (const c of cuts) s.vr(c - 1, top, s.y - top, p.line, 0.6); };
  head();
  d.lines.forEach((l, i) => { const L = s.wrap(l.text, W[0], { z }), lh = z * lead, last = i === d.lines.length - 1, h = L.length * lh + 2 * pad; const over = (x: number) => s.y + x > t.bottom;
    if (n > 0 && (over(h) && h < 420 || (last && end(s.y + h) > t.bottom))) { close(); s.next(); head(); }
    let rest = L, first = true; while (rest.length) { const fits = Math.max(1, Math.floor((t.bottom - s.y - 2 * pad) / lh)), part = rest.slice(0, fits); rest = rest.slice(fits); const H = part.length * lh + 2 * pad;
      if (t.row === "om" && i % 2 === 0) s.rect(t.x, s.y, t.w, H, p.tint); part.forEach((x, j) => s.text(x, X[0], s.y + pad + j * lh, { z, lead, f: t.strong ? "b" : "n" })); if (first) cells(s.y + pad, ["", l.qty, l.price, l.vat, l.amount], { z, lead }); first = false; s.y += H; n++; if (t.row === "lijn") s.hr(t.x, s.y, t.w, p.line, 0.5); if (rest.length) { close(); s.next(); head(); } } });
  close();
}
/** Bedragen onder de tabel; het totaal valt op. */
function sums({ s, d, p }: C, x: number, y: number, w: number, o: { z?: number; tz?: number; style: "lijn" | "dubbel" | "vlak" | "licht" | "kader" | "groot"; aw?: number } ): number {
  const z = o.z ?? 9, tz = o.tz ?? 12, aw = o.aw ?? 88, inset = o.style === "vlak" || o.style === "licht" || o.style === "kader" ? 10 : 0; const top = y; if (o.style === "kader") y += 6;
  for (const [l, v] of d.sums) { const b = s.text(l, x + inset, y, { w: w - aw - inset * 2, z, c: s.soft }); s.text(v, x + w - inset - aw, y, { w: aw, a: "r", z, tn: true, fit: true }); y = b + 2.5; }
  y += 3; const [tl, tv] = d.total; const tw = w - inset * 2, big = o.style === "groot"; const fitZ = (() => { let q = tz; while (q > 8 && s.width(tv, { z: q, f: "t" }) > tw * (big ? 1 : 0.58)) q -= 0.5; return q; })();
  const lab = Math.max(z, Math.min(tz - 1, 10.5)), H = Math.max(fitZ * 1.3, lab * 1.38);
  if (o.style === "vlak" || o.style === "licht") { const dark = o.style === "vlak", h = H + 16; s.rect(x, y, w, h, dark ? p.dark : p.tint, 6); s.text(tl, x + inset, y + 8 + (H - lab * 1.38) / 2, { z: lab, f: "b", c: dark ? WHITE : p.dark, w: tw * 0.42, fit: true }); s.text(tv, x + inset, y + 8 + (H - fitZ * 1.38) / 2, { w: tw, a: "r", z: fitZ, f: "t", c: dark ? WHITE : p.dark }); return y + h; }
  if (big) { s.hr(x, y, w, p.dark, 1.8); y += 7; y = s.text(tl, x, y, { z: lab, f: "b", c: p.dark, w, a: "r" }); return s.text(tv, x, y, { w, z: fitZ, f: "t", c: p.dark, a: "r", lead: 1.2 }); }
  s.hr(x, y, w, p.dark, o.style === "dubbel" ? 0.8 : 1); y += 5; s.text(tl, x + inset, y + (H - lab * 1.38) / 2, { z: lab, f: "b", c: p.dark, w: tw * 0.42, fit: true }); s.text(tv, x + inset, y + (H - fitZ * 1.38) / 2, { w: tw, a: "r", z: fitZ, f: "t", c: p.dark }); y += H + 4;
  if (o.style === "dubbel") { s.hr(x, y, w, p.dark, 0.6); s.hr(x, y + 2, w, p.dark, 0.6); y += 3; } if (o.style === "kader") { y += 3; s.box(x, top, w, y - top, p.line, 0.7); } return y;
}
/** Betaaltekst, verlegging en verwijzing. Staat altijd in de buurt van het totaal. */
function words({ s, d, p }: C, x: number, y: number, w: number, z = 9, o: { c?: string } = {}): number { if (d.reverse) y = s.text(d.reverse, x, y, { w, z, f: "b", c: o.c ?? p.dark }) + 4; return s.text(d.pay, x, y, { w, z, c: o.c }); }
function notes({ s, d }: C, x: number, w: number, bottom: number, z = 9) { if (!d.notes) return; const lh = z * 1.4; s.y += 14; for (const l of s.wrap(d.notes, w, { z })) { if (s.y + lh > bottom) s.next(); s.text(l, x, s.y, { z, lead: 1.4 }); s.y += lh; } }
/** Links de QR met betaaltekst, rechts de bedragen. */
function tailRow(c: C, x: number, w: number, o: { sw: number; style: Parameters<typeof sums>[4]["style"]; tz?: number; z?: number; qr?: number; gap?: number; plate?: boolean }): number { const { s, d } = c, y = s.y + (o.gap ?? 12), lw = w - o.sw - 24, q = o.qr ?? 82, has = !!d.qr; const r = sums(c, x + w - o.sw, y, o.sw, { style: o.style, tz: o.tz, z: o.z }); let l = y; if (has) { qr(c, x, y + 1, q); const tx = x + q + 2; l = words(c, tx, y, lw - q - 2, o.z ?? 9); l = Math.max(s.text(SCAN, tx, l + 3, { z: 8, c: s.soft, w: lw - q - 2 }), y + q - 6); } else l = words(c, x, y, lw, o.z ?? 9); s.y = Math.max(l, r); return s.y; }
const footText = ({ s, d }: C, x: number, y: number, w: number, a: "l" | "c" = "l", z = 8) => (d.footer ? s.text(d.footer, x, y - s.height(d.footer, w, { z }) , { w, a, z, c: s.soft }) : y);
const pageNo = ({ s }: C, i: number, n: number, x: number, y: number, w: number, a: "l" | "r" | "c" = "r", c?: string) => { if (n > 1) s.text(`Pagina ${i + 1} van ${n}`, x, y, { w, a, z: 8, c: c ?? s.soft }); };
const cont = ({ s, d, p }: C, x: number, w: number, y = 40) => { s.text(`${d.title} ${no(d)}, vervolg`, x, y, { z: 9, f: "b", c: p.dark, w, fit: true }); s.y = y + 22; };

type Layout = { page?: (c: C, first: boolean) => void; body: (c: C) => void; foot: (c: C, i: number, n: number) => void };
const run = (c: C, t: Table, tail: (c: C) => number) => { const end = (y: number) => y + c.s.measure(() => tail(c), y); table(c, t, end); if (end(c.s.y) > t.bottom) c.s.next(); tail(c); };

const L: Record<LayoutKey, Layout> = {
  huidig: {
    page: (c, first) => { if (!first) cont(c, 40, 515); },
    body: (c) => { const { s, d, p } = c; logo(c, 40, 30, 190, 46); s.text(d.title, 200, 34, { w: 355, a: "r", z: 17, f: "b", c: p.dark }); s.text(d.number ?? "Concept, niet geldig als factuur", 200, 57, { w: 355, a: "r", c: s.soft }); const a = buyer(c, 40, 118, 260, { nameZ: 10.5, z: 10 }), b = s.text([d.seller.name, ...from(d), ...legal(d)].join("\n"), 345, 118, { w: 210, a: "r", lead: 1.45, c: "#4b5b69" }); s.y = Math.max(a, b) + 22;
      const m = meta(d, false), h = s.measure(() => columns(c, m, 52, s.y + 8, 491, { gap: 10, z: 9.5 }), s.y) + 9; s.rect(40, s.y, 515, h, p.tint, 6); columns(c, m, 52, s.y + 8, 491, { gap: 10, z: 9.5, c: p.dark }); s.y += h + 20;
      run(c, { x: 40, w: 515, bottom: 770, z: 9.5, head: "nu", row: "lijn", pad: 3.6 }, (k) => tailRow(k, 40, 515, { sw: 225, style: "lijn", tz: 12, z: 9.5 })); notes(c, 40, 515, 775, 9.5); },
    foot: (c, i, n) => { const { s, d } = c; footText(c, 40, 802, 515); s.text([d.seller.name, ...contact(d)].join(", "), 40, 806, { z: 7.5, c: s.soft, w: 430, fit: true }); pageNo(c, i, n, 455, 806, 100); },
  },
  klassiek: {
    page: (c, first) => { if (!first) { const { s, d, p } = c; s.text(`${d.title} ${no(d)}, vervolg`, 56, 40, { w: 483, a: "c", f: "b", c: p.dark, fit: true }); s.hr(56, 58, 483, p.dark, 0.6); s.y = 70; } },
    body: (c) => { const { s, d, p } = c; let y = logo(c, 157, 34, 280, 46, { a: "c" }) + 8; if (d.logo) y = s.text(d.seller.name, 56, y, { w: 483, a: "c", f: "b", z: 10, lead: 1.3 }) + 1; y = s.text(from(d).join(", "), 56, y, { w: 483, a: "c", z: 8.5, c: s.soft }) + 7; s.hr(56, y, 483, p.dark, 0.6); s.hr(56, y + 2.2, 483, p.dark, 0.6); y += 16; y = s.text(d.title, 56, y, { w: 483, a: "c", f: "t", z: 21, lead: 1.15, c: p.dark }); y = s.text(d.number ? `Nummer ${d.number}` : "Concept", 56, y, { w: 483, a: "c", z: 10.5, c: s.soft }) + 18; const a = buyer(c, 56, y, 240, { label: "Aan" }), b = pairs(c, meta(d, false), 328, y + 1, 211, 78, { right: true }); s.y = Math.max(a, b) + 20;
      run(c, { x: 56, w: 483, bottom: 760, head: "lijn", row: "niets", pad: 3.6 }, (k) => { k.s.hr(56, k.s.y + 3, 483, p.dark, 0.8); return tailRow(k, 56, 483, { sw: 222, style: "dubbel", tz: 13, gap: 14 }); }); notes(c, 56, 483, 765); },
    foot: (c, i, n) => { const { s, d, p } = c; footText(c, 56, 782, 483, "c"); s.hr(56, 786, 483, p.line); s.text([...legal(d)].join(", "), 56, 791, { w: 483, a: "c", z: 8, c: s.soft, fit: true }); s.text(contact(d).join(", "), 56, 802, { w: 483, a: "c", z: 8, c: s.soft, fit: true }); pageNo(c, i, n, 56, 814, 483, "c"); },
  },
  modern: {
    page: (c, first) => { if (!first) { cont(c, 44, 507); } },
    body: (c) => { const { s, d, p } = c; logo(c, 331, 40, 220, 44, { a: "r" }); s.text(d.title, 44, 32, { f: "t", z: d.credit ? 30 : 36, lead: 1.15, c: p.dark }); s.text(no(d), 44, 74, { z: 13, f: "b", c: p.main, w: 270, fit: true }); s.rect(44, 104, 56, 4, p.main, 2); let y = columns(c, meta(d, false), 44, 124, 507, { z: 10 }) + 18; s.hr(44, y, 507); y += 14; const a = buyer(c, 44, y, 250, { label: "Factuur voor" }), t = s.text("Van", 331, y, { z: 8, c: s.soft }) + 1.5, u = s.text(d.seller.name, 331, t, { f: "b", z: 10.5, lead: 1.25, w: 220 }) + 1, b = s.text([...from(d), ...legal(d)].join("\n"), 331, u, { w: 220, lead: 1.42 }); s.y = Math.max(a, b) + 22;
      run(c, { x: 44, w: 507, bottom: 772, head: "licht", row: "lijn", pad: 5.5, radius: 6 }, (k) => tailRow(k, 44, 507, { sw: 232, style: "vlak", tz: 17, gap: 16 })); notes(c, 44, 507, 776); },
    foot: (c, i, n) => { const { s, d } = c; footText(c, 44, 800, 507); s.text(contact(d).join(", "), 44, 804, { z: 8, c: s.soft, w: 400, fit: true }); pageNo(c, i, n, 451, 804, 100); },
  },
  luxe: {
    page: (c, first) => { const { s, d, p } = c; if (first) { s.rect(0, 0, PW, 128, p.dark); s.rect(0, 128, PW, 3, p.main); } else { s.rect(0, 0, PW, 44, p.dark); s.text(`${d.title} ${no(d)}, vervolg`, 54, 15, { f: "b", c: WHITE, w: 487, fit: true }); s.y = 66; } s.rect(0, PH - 66, PW, 66, p.dark); },
    body: (c) => { const { s, d, p } = c; logo(c, 54, 40, 210, 50, { white: true }); s.text(d.title, 281, 36, { w: 260, a: "r", f: "t", z: 27, lead: 1.15, c: WHITE }); s.text(no(d), 281, 70, { w: 260, a: "r", z: 12, c: p.tint, fit: true }); const y = 160, a = buyer(c, 54, y, 250, { label: "Voor", nameZ: 12, z: 9.5 }), b = pairs(c, meta(d, false), 331, y + 2, 210, 80, { right: true, z: 9.5, gap: 4 }); s.y = Math.max(a, b) + 30;
      run(c, { x: 54, w: 487, bottom: 744, head: "lijn", row: "lijn", pad: 7, z: 9.5 }, (k) => tailRow(k, 54, 487, { sw: 226, style: "groot", tz: 25, gap: 18, z: 9.5 })); notes(c, 54, 487, 748, 9.5); },
    foot: (c, i, n) => { const { s, d, p } = c; footText(c, 54, 768, 487); s.text(`${d.seller.name}, ${from(d).join(", ")}`, 54, PH - 56, { z: 8.5, f: "b", c: WHITE, w: 400, fit: true }); s.text(legal(d).join(", "), 54, PH - 43, { z: 8, c: p.tint, w: 487, fit: true }); s.text(contact(d).join(", "), 54, PH - 31.5, { z: 8, c: p.tint, w: 487, fit: true }); pageNo(c, i, n, 441, PH - 56, 100, "r", p.tint); },
  },
  minimaal: {
    page: (c, first) => { if (!first) cont(c, 166, 385); },
    body: (c) => { const { s, d } = c; const lab = (t: string, y: number) => s.text(t, 44, y, { z: 9, c: s.soft, w: 112 }); logo(c, 44, 40, 110, 30); s.text(d.title, 166, 40, { z: 17, f: "t", lead: 1.15, w: 385 }); let y = 92; lab("Aan", y); y = buyer(c, 166, y, 385, { nameZ: 9 }) + 18; lab("Gegevens", y); y = pairs(c, meta(d), 166, y, 385, 88) + 16; s.y = y;
      lab("Diensten", s.y + 2); run(c, { x: 166, w: 385, bottom: 742, head: "tekst", row: "niets", pad: 3.8, cols: [56, 64, 42, 74], gap: 8 }, (k) => { const S = k.s; let t = S.y + 14; S.text("Totaal", 44, t, { z: 9, c: S.soft }); t = sums(k, 166, t, 385, { style: "lijn", tz: 13 }) + 16; S.text(d.credit ? "Toelichting" : "Betaling", 44, t, { z: 9, c: S.soft }); const has = !!d.qr; const b = words(k, 166, t, has ? 290 : 385); if (has) qr(k, 478, t + 2, 88); S.y = Math.max(b, has ? t + 82 : 0); return S.y; }); notes(c, 166, 385, 750); },
    foot: (c, i, n) => { const { s, d } = c; footText(c, 166, 766, 385); if (i === n - 1 || n === 1) { s.text("Van", 44, 774, { z: 8, c: s.soft }); } s.text(`${d.seller.name}, ${from(d).join(", ")}`, 166, 774, { z: 8, w: 385, fit: true }); s.text(legal(d).join(", "), 166, 786, { z: 8, c: s.soft, w: 385, fit: true }); s.text(contact(d).join(", "), 166, 798, { z: 8, c: s.soft, w: 385, fit: true }); pageNo(c, i, n, 44, 798, 100, "l"); },
  },
  zakelijk: {
    page: (c, first) => { if (!first) cont(c, 40, 515); },
    body: (c) => { const { s, d, p } = c; const lb = logo(c, 40, 36, 210, 48), sb = s.text(d.seller.name, 300, 34, { w: 255, a: "r", f: "b", z: 9.5 }), sd = s.text([...from(d), ...legal(d)].join("\n"), 300, sb, { w: 255, a: "r", z: 8.5, c: s.soft, lead: 1.42 }); let y = Math.max(lb, sd) + 16; y = s.text(`${d.title} ${no(d)}`, 40, y, { f: "b", z: 16, c: p.dark, w: 515, fit: true }) + 3; s.hr(40, y, 515, p.dark, 1.6); y += 12;
      const m = meta(d, false), bw = 250, mx = 306, mw = 249, z = 9; const bh = s.measure(() => buyer(c, 50, y + 8, bw - 20, { label: "Factuuradres" }), y) + 8; const hs = m.map(([, v]) => Math.max(1, s.wrap(v, mw - 100, { z, f: "b" }).length) * z * 1.38 + 7), mh = hs.reduce((q, x) => q + x, 0), H = Math.max(bh, mh); s.box(40, y, bw, H, p.line, 0.8); buyer(c, 50, y + 8, bw - 20, { label: "Factuuradres" }); s.rect(mx, y, 88, H, p.tint); let my = y; const extra = (H - mh) / m.length; m.forEach(([l, v], i) => { const h = hs[i] + extra; s.text(l, mx + 8, my + (h - z * 1.38) / 2, { z }); const vh = s.height(v, mw - 100, { z, f: "b" }); s.text(v, mx + 96, my + (h - vh) / 2, { z, f: "b", w: mw - 100 }); my += h; if (i < m.length - 1) s.hr(mx, my, mw); }); s.box(mx, y, mw, H, p.line, 0.8); s.y = y + H + 18;
      run(c, { x: 40, w: 515, bottom: 772, head: "vlak", row: "lijn", vlines: true, pad: 4.5, cols: [62, 74, 50, 84] }, (k) => tailRow(k, 40, 515, { sw: 240, style: "kader", tz: 12.5, gap: 14 })); notes(c, 40, 515, 776); },
    foot: (c, i, n) => { const { s, d, p } = c; footText(c, 40, 796, 515); s.hr(40, 799, 515, p.dark, 0.8); s.text(contact(d).join(", "), 40, 804, { z: 8, c: s.soft, w: 400, fit: true }); pageNo(c, i, n, 455, 804, 100); },
  },
  compact: {
    page: (c, first) => { if (!first) { cont(c, 36, 523, 28); c.s.y = 46; } },
    body: (c) => { const { s, d, p } = c; const lb = logo(c, 36, 28, 150, 32), t = s.text(`${d.title} ${no(d)}`, 260, 26, { w: 299, a: "r", f: "b", z: 13, c: p.dark, fit: true }), sd = s.text([`${d.seller.name}, ${from(d).join(", ")}`, legal(d).join(", ")].join("\n"), 200, t, { w: 359, a: "r", z: 8, c: s.soft, lead: 1.35 }); let y = Math.max(lb, sd) + 8; s.hr(36, y, 523, p.main, 1.6); y += 9; const m = meta(d, false), half = Math.ceil(m.length / 2); const a = buyer(c, 36, y, 202, { z: 8, nameZ: 9, lead: 1.32 }), b1 = pairs(c, m.slice(0, half), 248, y, 168, 58, { z: 8, gap: 1.5 }), b2 = pairs(c, m.slice(half), 424, y, 135, 56, { z: 8, gap: 1.5 }); s.y = Math.max(a, b1, b2) + 10;
      run(c, { x: 36, w: 523, bottom: 796, head: "vlak", row: "om", pad: 2.1, z: 8, lead: 1.28, cols: [54, 62, 42, 70] }, (k) => tailRow(k, 36, 523, { sw: 200, style: "lijn", tz: 11.5, z: 8, gap: 9, qr: 76 })); notes(c, 36, 523, 800, 8); },
    foot: (c, i, n) => { const { s, d } = c; footText(c, 36, 812, 523); s.text(contact(d).join(", "), 36, 814, { z: 8, c: s.soft, w: 420, fit: true }); pageNo(c, i, n, 459, 814, 100); },
  },
  zijbalk: {
    page: (c, first) => { const { s, d, p } = c; s.rect(0, 0, 168, PH, p.dark); if (!first) { logo(c, 22, 40, 124, 40, { white: true }); s.text(`${d.title} ${no(d)}, vervolg`, 192, 40, { f: "b", c: p.dark, w: 367, fit: true }); s.y = 62; } },
    body: (c) => { const { s, d, p } = c; let y = logo(c, 22, 40, 124, 50, { white: true }) + 26; y = s.text(d.seller.name, 22, y, { w: 128, f: "b", z: 9, c: WHITE, lead: 1.3 }) + 2; y = s.text([...from(d), "", ...contact(d), "", ...[d.seller.kvk && `KvK ${d.seller.kvk}`, d.seller.vat && `Btw-id ${d.seller.vat}`, d.seller.iban && `IBAN\n${showIban(d.seller.iban)}`].filter(Boolean)].join("\n").replace(/\n{3,}/g, "\n\n"), 22, y, { w: 134, z: 8.5, c: p.tint, lead: 1.45 }) + 18; if (d.qr) { s.hr(22, y, 124, p.tint, 0.5); y += 14; qr(c, 22, y, 104, true); s.text(SCAN, 22, y + 109, { w: 128, z: 8.5, c: WHITE }); }
      s.text(d.title, 192, 34, { f: "t", z: 27, lead: 1.15, c: p.dark }); s.text(no(d), 192, 67, { z: 12, f: "b", c: p.main, w: 367, fit: true }); y = 100; const a = buyer(c, 192, y, 178, { label: "Aan" }), b = pairs(c, meta(d, false), 386, y + 1, 173, 70, {}); s.y = Math.max(a, b) + 20;
      run(c, { x: 192, w: 367, bottom: 772, head: "lijn", row: "lijn", pad: 5, cols: [54, 62, 40, 72], gap: 8 }, (k) => { const S = k.s; const r = sums(k, 322, S.y + 14, 237, { style: "licht", tz: 16 }); S.y = words(k, 192, r + 14, 367); return S.y; }); notes(c, 192, 367, 776); },
    foot: (c, i, n) => { const { s } = c; footText(c, 192, 806, 367); pageNo(c, i, n, 22, 804, 124, "l", s.p.tint); },
  },
  bedrag: {
    page: (c, first) => { if (!first) cont(c, 44, 507); },
    body: (c) => { const { s, d, p } = c; s.rect(318, 0, PW - 318, 158, p.main); const w = 233; s.text(d.credit ? "Creditbedrag" : d.total[1].includes("-") ? "Totaal" : "Te betalen", 340, 40, { z: 11, f: "b", c: WHITE }); s.text(d.total[1], 340, 56, { w, z: 31, f: "t", c: WHITE, lead: 1.2, fit: true }); s.text(d.credit ? (d.creditOf ? `Hoort bij factuur ${d.creditOf}` : "") : `Vervaldatum ${d.due}`, 340, 101, { z: 11, c: WHITE, w }); logo(c, 44, 40, 200, 46); s.text(`${d.title} ${no(d)}`, 44, 112, { f: "t", z: 18, c: p.dark, w: 260, fit: true });
      const y = 182, a = buyer(c, 44, y, 250, { label: "Voor" }), b = pairs(c, meta(d, false).filter(([l]) => l !== "Vervaldatum" && l !== "Bij factuur"), 340, y + 1, 211, 78); s.y = Math.max(a, b) + 22;
      run(c, { x: 44, w: 507, bottom: 758, head: "zwaar", row: "lijn", pad: 5 }, (k) => tailRow(k, 44, 507, { sw: 226, style: "lijn", tz: 13, gap: 13 })); notes(c, 44, 507, 762); },
    foot: (c, i, n) => { const { s, d, p } = c; footText(c, 44, 778, 507); s.rect(44, 783, 32, 3, p.main); s.text(`${d.seller.name}, ${from(d).join(", ")}`, 44, 790, { z: 8, f: "b", w: 400, fit: true }); s.text(legal(d).join(", "), 44, 801, { z: 8, c: s.soft, w: 400, fit: true }); s.text(contact(d).join(", "), 44, 812, { z: 8, c: s.soft, w: 400, fit: true }); pageNo(c, i, n, 451, 812, 100); },
  },
  brief: {
    page: (c, first) => { const { s, p } = c; s.hr(12, PH / 3, 10, p.line); s.hr(12, (PH / 3) * 2, 10, p.line); if (!first) cont(c, 57, 481, 48); },
    body: (c) => { const { s, d, p } = c; const lb = logo(c, 338, 38, 200, 44, { a: "l" }) + 10; s.text([d.seller.name, ...from(d), "", ...contact(d), "", ...legal(d)].join("\n").replace(/\n{3,}/g, "\n\n"), 338, lb, { w: 200, z: 8.5, c: s.soft, lead: 1.42 }); s.text(`${d.seller.name}, ${from(d).join(", ")}`, 57, 124, { z: 7, c: s.soft, w: 240, fit: true }); const a = buyer(c, 57, 140, 240, { nameZ: 10.5, z: 10, lead: 1.36 }); let y = Math.max(a, 262) + 14; y = s.text(`${d.place ? `${d.place}, ` : ""}${d.date}`, 57, y, { z: 10 }) + 10; y = s.text(`${d.title} ${no(d)}`, 57, y, { z: 14, f: "b", c: p.dark, w: 481, fit: true }) + 6; y = columns(c, meta(d, false).filter(([l]) => l !== "Factuurdatum"), 57, y, 481, { z: 9.5 }); s.y = y + 16;
      const strip = !!d.seller.iban && !d.credit && !!d.pay; run(c, { x: 57, w: 481, bottom: strip ? 772 : 780, head: "lijn", row: "lijn", pad: 4, z: 9.5 }, (k) => { const S = k.s; let t = sums(k, 312, S.y + 10, 226, { style: "lijn", tz: 12.5, z: 9.5 }); if (!strip) { t = words(k, 57, t + 12, 481, 9.5); S.y = t; return t; } if (d.reverse) t = S.text(d.reverse, 57, t + 8, { w: 481, f: "b", c: p.dark }); const nh = d.notes ? S.height(d.notes, 481, { lead: 1.4 }) + 14 : 0; const top = Math.max(t + 16 + nh, 640); S.hr(0, top, PW, S.soft, 0.6, 3); const lx = 57; let yy = top + 13; S.text("Betalen", lx, yy, { f: "b", z: 11.5, c: p.dark }); yy += 20; const f = pairs(k, [["Bedrag", d.total[1]], ["Rekening", showIban(d.seller.iban)], ["Ten name van", d.seller.name], ["Vermeld", d.ref], ["Vervaldatum", d.due]], lx, yy, 340, 80, { z: 9, gap: 2.4 }); if (qr(k, 452, top + 16, 100)) S.text(SCAN, 432, top + 107, { z: 8, c: S.soft, w: 106, a: "r" }); if (nh) S.text(d.notes, 57, t + 14, { w: 481, lead: 1.4 }); S.y = Math.max(f, d.qr ? top + 121 : 0); return S.y; }); if (!strip) notes(c, 57, 481, 784, 9.5); },
    foot: (c, i, n) => { footText(c, 57, 810, 481); pageNo(c, i, n, 438, 812, 100); },
  },
  raster: {
    page: (c, first) => { if (!first) { const { s, d, p } = c; s.hr(44, 38, 507, p.dark, 3); s.text(`${d.title} ${no(d)}, vervolg`, 44, 46, { f: "b", c: p.dark, w: 507, fit: true }); s.y = 70; } },
    body: (c) => { const { s, d, p } = c; logo(c, 391, 42, 160, 42, { a: "r" }); s.text(d.title, 44, 38, { z: 12, f: "b", c: p.main }); s.text(no(d), 44, 52, { z: 44, f: "t", c: p.dark, w: 330, fit: true, lead: 1.15 }); s.hr(44, 116, 507, p.dark, 3); let y = 128; const X = (i: number) => [44, 0, 256, 416][i], cw = 135; const lab = (t: string, i: number) => s.text(t, X(i), y, { z: 8.5, f: "b", c: p.main }) + 3; const a = buyer(c, X(0), lab("Aan", 0), 194, { nameZ: 10 }), b = s.text([d.seller.name, ...from(d), d.seller.kvk && `KvK ${d.seller.kvk}`, d.seller.vat && `Btw-id ${d.seller.vat}`].filter(Boolean).join("\n"), X(2), lab("Van", 2), { w: 146, z: 8.5, lead: 1.42 }); let q = lab("Gegevens", 3); for (const [l, v] of meta(d, false)) { s.text(l, X(3), q, { z: 8, c: s.soft }); q = s.text(v, X(3), q + 10.5, { z: 9, f: "b", w: cw, lead: 1.25 }) + 3.5; } s.y = Math.max(a, b, q) + 18;
      run(c, { x: 44, w: 507, bottom: 770, head: "zwaar", row: "lijn", pad: 6, strong: false }, (k) => tailRow(k, 44, 507, { sw: 245, style: "groot", tz: 30, gap: 14, qr: 92 })); notes(c, 44, 507, 774); },
    foot: (c, i, n) => { const { s, d } = c; footText(c, 44, 800, 507); s.text([...contact(d), d.seller.iban && `IBAN ${showIban(d.seller.iban)}`].filter(Boolean).join(", "), 44, 804, { z: 8, c: s.soft, w: 410, fit: true }); pageNo(c, i, n, 451, 804, 100); },
  },
};
export const CURRENT_PALETTE: Palette = { dark: "#13517c", main: "#13517c", tint: "#eef4f9", line: "#dbe3ea" };
/** Maakt alle pagina's van één factuur in de gekozen indeling. */
export function layout(key: LayoutKey, d: Doc, p: Palette, f: InvoiceFont) {
  const l = L[key], sh: Sheet = new Sheet(p, f, (x, first) => { x.y = 40; l.page?.({ s: x, d, p }, first); }); sh.next(); const c = { s: sh, d, p }; l.body(c); const n = sh.pages.length;
  sh.pages.forEach((ops, i) => { sh.ops = ops; l.foot(c, i, n); if (!d.number) { sh.text(d.sample ? "Voorbeeld" : "Concept, niet geldig als factuur", 0, PH - 15, { w: PW, a: "c", z: 8, f: "b", c: key === "luxe" ? "#ffffff" : key === "zijbalk" ? p.dark : p.dark }); } }); return sh.pages;
}
