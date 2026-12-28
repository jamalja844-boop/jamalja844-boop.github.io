import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { OPTIONS, COMPANY, type OptionKey } from "@/shared/constants";
import { file, bad } from "./http";
import { nlShort } from "./util";

export type Col = { key: string; label: string; type?: string; options?: OptionKey; width?: number };
const asset = (n: string) => join(process.env.ASSETS_DIR ?? join(process.cwd(), "assets"), n);
export const assetPath = asset;
function text(col: Col, r: any): string | number | Date | null {
  let v = col.key.split(".").reduce((o: any, k) => o?.[k], r);
  if (col.type === "relation") { const o = r[col.key.replace(/Id$/, "")]; return o ? o.name ?? `${o.firstName} ${o.lastName}` : ""; }
  if (v === null || v === undefined) return "";
  if (col.options) return (OPTIONS[col.options] as any[]).find((o) => o.value === v)?.label ?? v;
  if (col.type === "bool") return v ? "Ja" : "Nee";
  if (col.type === "tags") return v.join(", ");
  if (col.type === "date" || col.type === "datetime") return new Date(v);
  if (["money", "number", "percent"].includes(col.type ?? "")) return Number(v);
  return typeof v === "object" ? JSON.stringify(v) : v;
}
const money = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }); const num = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 2 });
const show = (c: Col, v: any) => v === "" || v === null ? "" : v instanceof Date ? (c.type === "datetime" ? new Intl.DateTimeFormat("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" }).format(v) : nlShort(v)) : c.type === "money" ? money.format(v) : c.type === "percent" ? num.format(v) + "%" : c.type === "number" ? num.format(v) : String(v);
/** Voorkomt dat een spreadsheet ingevoerde tekst als formule uitvoert. */
const safe = (v: any) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s()-]+$/.test(v) ? "'" + v : v);

export type Sheet = { title: string; cols: Col[]; rows: any[]; totals?: Record<string, number> };
export async function xlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(); wb.creator = "CLEAN CRM PRO";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.replace(/[\\/*?:[\]]/g, " ").slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.cols.map((c) => ({ header: c.label, key: c.key, width: Math.min(45, Math.max(12, c.label.length + 3, ...s.rows.slice(0, 200).map((r) => show(c, text(c, r)).length + 2))), style: { numFmt: c.type === "money" ? '€ #,##0.00' : c.type === "date" ? "dd-mm-yyyy" : c.type === "datetime" ? "dd-mm-yyyy hh:mm" : c.type === "percent" ? '0.0"%"' : undefined } as any }));
    s.rows.forEach((r) => ws.addRow(s.cols.map((c) => { const v = text(c, r); return v === "" ? null : safe(v); })));
    if (s.totals) { const t = ws.addRow(s.cols.map((c, i) => s.totals![c.key] ?? (i === 0 ? "Totaal" : null))); t.font = { bold: true }; }
    const h = ws.getRow(1); h.font = { bold: true, color: { argb: "FFFFFFFF" } }; h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF13517C" } };
    if (s.cols.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.cols.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export function pdfDoc(landscape = false) {
  const doc = new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", margins: { top: 40, left: 40, right: 40, bottom: 20 }, bufferPages: true, info: { Title: "Clean Schoonmaakbedrijf B.V.", Author: COMPANY.name } });
  const chunks: Buffer[] = []; doc.on("data", (b: Buffer) => chunks.push(b));
  const done = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(chunks)))); return { doc, done };
}
export function pdfHead(doc: PDFKit.PDFDocument, title: string, sub?: string) {
  const logo = asset("logo.png"); if (existsSync(logo)) doc.image(logo, 40, 30, { height: 46 });
  doc.fillColor("#13517C").font("Helvetica-Bold").fontSize(17).text(title, 200, 36, { align: "right", width: doc.page.width - 240 });
  if (sub) doc.fillColor("#5b6b7a").font("Helvetica").fontSize(9).text(sub, 200, 58, { align: "right", width: doc.page.width - 240 });
  doc.x = 40; doc.y = 96;
}
export function pdfFoot(doc: PDFKit.PDFDocument) {
  const r = doc.bufferedPageRange();
  for (let i = 0; i < r.count; i++) { doc.switchToPage(i); doc.font("Helvetica").fontSize(7.5).fillColor("#7a8894").text(`${COMPANY.name} | ${COMPANY.phone} | ${COMPANY.email} | KvK ${COMPANY.kvk} | Btw ${COMPANY.vat}`, 40, doc.page.height - 34, { lineBreak: false }); doc.text(`Pagina ${i + 1} van ${r.count}`, doc.page.width - 120, doc.page.height - 34, { width: 80, align: "right", lineBreak: false }); }
}
export function pdfTable(doc: PDFKit.PDFDocument, s: Sheet) {
  const W = doc.page.width - 80, raw = s.cols.map((c) => c.width ?? Math.min(34, Math.max(c.label.length, ...s.rows.slice(0, 80).map((r) => show(c, text(c, r)).length), 5)));
  const sum = raw.reduce((a, b) => a + b, 0) || 1, ws = raw.map((x) => (x / sum) * W); const bottom = () => doc.page.height - 50; const right = (c: Col) => ["money", "number", "percent"].includes(c.type ?? "");
  const head = () => { const y = doc.y; doc.rect(40, y, W, 18).fill("#13517C"); let x = 40; doc.fillColor("#fff").font("Helvetica-Bold").fontSize(8); s.cols.forEach((c, i) => { doc.text(c.label, x + 4, y + 5, { width: ws[i] - 8, height: 10, ellipsis: true, align: right(c) ? "right" : "left" }); x += ws[i]; }); doc.y = y + 18; };
  const line = (vals: string[], bold = false, odd = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8); const h = Math.min(60, Math.max(14, ...vals.map((v, i) => doc.heightOfString(v || " ", { width: ws[i] - 8 }) + 6)));
    if (doc.y + h > bottom()) { doc.addPage(); doc.y = 40; head(); doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8); }
    const y = doc.y; if (odd) doc.rect(40, y, W, h).fill("#f3f6f9"); doc.fillColor("#1c2b38"); let x = 40;
    vals.forEach((v, i) => { doc.text(v, x + 4, y + 4, { width: ws[i] - 8, height: h - 4, ellipsis: true, align: right(s.cols[i]) ? "right" : "left" }); x += ws[i]; }); doc.y = y + h; doc.x = 40;
  };
  if (doc.y + 50 > bottom()) { doc.addPage(); doc.y = 40; }
  head(); s.rows.forEach((r, i) => line(s.cols.map((c) => show(c, text(c, r))), false, i % 2 === 1));
  if (!s.rows.length) line(["Geen gegevens in deze periode", ...s.cols.slice(1).map(() => "")]);
  if (s.totals) line(s.cols.map((c, i) => s.totals![c.key] !== undefined ? show(c, s.totals![c.key]) : i === 0 ? "Totaal" : ""), true); doc.y += 14;
}
export async function tablesPdf(title: string, sub: string, sheets: Sheet[]) {
  const { doc, done } = pdfDoc(sheets.some((s) => s.cols.length > 6)); pdfHead(doc, title, sub);
  for (const s of sheets) { if (sheets.length > 1) { if (doc.y > doc.page.height - 120) { doc.addPage(); doc.y = 40; } doc.font("Helvetica-Bold").fontSize(11).fillColor("#13517C").text(s.title, 40, doc.y); doc.y += 5; } pdfTable(doc, s); }
  pdfFoot(doc); doc.end(); return done;
}
export async function exportSheets(fmt: string, title: string, sub: string, sheets: Sheet[]) {
  const name = `${title} ${new Date().toISOString().slice(0, 10)}`;
  if (fmt === "xlsx") return file(await xlsx(sheets), `${name}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  if (fmt === "pdf") return file(await tablesPdf(title, sub, sheets), `${name}.pdf`, "application/pdf");
  if (fmt === "csv") { const s = sheets[0]; const esc = (v: any) => { const t = String(safe(v) ?? ""); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }; return file(Buffer.from("\ufeff" + [s.cols.map((c) => esc(c.label)).join(";"), ...s.rows.map((r) => s.cols.map((c) => { const v = text(c, r); return esc(v instanceof Date ? show(c, v) : typeof v === "number" ? String(v).replace(".", ",") : v); }).join(";"))].join("\r\n")), `${name}.csv`, "text/csv; charset=utf-8"); }
  throw bad("Onbekend exportformaat");
}
export const exportTable = (fmt: string, title: string, cols: Col[], rows: any[]) => exportSheets(fmt, title, `Overzicht van ${new Date().toLocaleDateString("nl-NL")}`, [{ title, cols, rows }]);
