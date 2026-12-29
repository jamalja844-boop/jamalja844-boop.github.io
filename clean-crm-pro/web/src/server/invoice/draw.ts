import PDFDocument from "pdfkit";
import { COMPANY } from "@/shared/constants";
import { font, fontPath, features, type FontFile, type Op, PH, PW } from "./canvas";
export type Img = { data: Buffer; mime: string; w: number; h: number };
export type Images = Record<string, Img>;
/** Tekent de pagina's als PDF. De gebruikte lettertypes worden ingesloten. */
export function toPdf(pages: Op[][], imgs: Images, info: { title: string; author: string; subject?: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: [PW, PH], margin: 0, autoFirstPage: false, bufferPages: false, lang: "nl-NL", displayTitle: true, info: { Title: info.title, Author: info.author, Subject: info.subject ?? "", Creator: "CLEAN CRM PRO", Producer: "CLEAN CRM PRO" } } as any); const chunks: Buffer[] = []; doc.on("data", (b: Buffer) => chunks.push(b)); const done = new Promise<Buffer>((ok, no) => { doc.on("end", () => ok(Buffer.concat(chunks))); doc.on("error", no); });
  for (const ops of pages) { doc.addPage({ size: [PW, PH], margin: 0 }); for (const o of ops) {
    if (o.t === "text") doc.font(fontPath(o.f)).fontSize(o.z).fillColor(o.c).text(o.s, o.x, o.y, { lineBreak: false, baseline: "alphabetic", features: features(o.tn) } as any);
    else if (o.t === "rect") (o.r ? doc.roundedRect(o.x, o.y, o.w, o.h, o.r) : doc.rect(o.x, o.y, o.w, o.h)).fill(o.c);
    else if (o.t === "box") (o.r ? doc.roundedRect(o.x, o.y, o.w, o.h, o.r) : doc.rect(o.x, o.y, o.w, o.h)).lineWidth(o.lw).stroke(o.c);
    else if (o.t === "line") { doc.moveTo(o.x1, o.y1).lineTo(o.x2, o.y2).lineWidth(o.w); if (o.dash) doc.dash(o.dash, { space: o.dash }); doc.stroke(o.c); if (o.dash) doc.undash(); }
    else if (o.t === "path") { doc.save(); doc.translate(o.x, o.y).scale(o.k); doc.path(o.d).fill(o.c); doc.restore(); }
    else if (o.t === "img" && imgs[o.k]) doc.image(imgs[o.k].data, o.x, o.y, { width: o.w, height: o.h });
  } }
  doc.end(); return done;
}
const n = (x: number) => String(Math.round(x * 100) / 100), esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Tekent één pagina als SVG. Letters worden als vorm getekend, dus het voorbeeld heeft geen lettertypes nodig en is overal gelijk aan de PDF. */
export function toSvg(ops: Op[], imgs: Images, title = "Factuur"): string {
  const defs = new Map<string, string>(), ids = new Map<FontFile, string>(), body: string[] = [];
  for (const o of ops) {
    if (o.t === "text") { const F = font(o.f), k = o.z / F.unitsPerEm, run = F.layout(o.s, features(o.tn)); let fid = ids.get(o.f); if (!fid) { fid = "abcdefghi"[ids.size]; ids.set(o.f, fid); } let x = 0; const use: string[] = [];
      run.glyphs.forEach((g: any, i: number) => { const p = run.positions[i], id = fid + g.id.toString(36); if (!defs.has(id)) defs.set(id, g.path.toSVG()); if (defs.get(id)) use.push(`<use href="#${id}" x="${n(x + p.xOffset)}"${p.yOffset ? ` y="${n(p.yOffset)}"` : ""}/>`); x += p.xAdvance; }); body.push(`<g fill="${o.c}" transform="matrix(${k.toFixed(6)} 0 0 ${(-k).toFixed(6)} ${n(o.x)} ${n(o.y)})">${use.join("")}</g>`); }
    else if (o.t === "rect") body.push(`<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}"${o.r ? ` rx="${o.r}"` : ""} fill="${o.c}"/>`);
    else if (o.t === "box") body.push(`<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}"${o.r ? ` rx="${o.r}"` : ""} fill="none" stroke="${o.c}" stroke-width="${o.lw}"/>`);
    else if (o.t === "line") body.push(`<path d="M${n(o.x1)} ${n(o.y1)}L${n(o.x2)} ${n(o.y2)}" stroke="${o.c}" stroke-width="${o.w}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`);
    else if (o.t === "path") body.push(`<path transform="matrix(${o.k} 0 0 ${o.k} ${n(o.x)} ${n(o.y)})" d="${o.d}" fill="${o.c}"/>`);
    else if (o.t === "img" && imgs[o.k]) body.push(`<image x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" href="data:${imgs[o.k].mime};base64,${imgs[o.k].data.toString("base64")}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}" height="${PH}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><rect width="100%" height="100%" fill="#fff"/><defs>${[...defs].filter(([, d]) => d).map(([id, d]) => `<path id="${id}" d="${d}"/>`).join("")}</defs>${body.join("")}</svg>`;
}
export const DEFAULT_AUTHOR = COMPANY.name;
