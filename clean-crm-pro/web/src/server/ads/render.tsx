import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { AD_OPTIONS, FORMATS, type Format } from "@/shared/ads";
import { db } from "../db";
import { assetPath } from "../export";
import { loadFile } from "../files";
import type { Design } from "./concepts";
import { hsl, type Profile } from "./site";

const font = (f: string) => readFile(assetPath(`fonts/${f}.woff`));
let fonts: Promise<any[]> | null = null;
export const loadFonts = () => (fonts ??= Promise.all([["Kop", "bricolage-grotesque-latin-700-normal", 700], ["Kop", "bricolage-grotesque-latin-800-normal", 800], ["Tekst", "instrument-sans-latin-500-normal", 500], ["Tekst", "instrument-sans-latin-700-normal", 700]].map(async ([name, f, weight]) => ({ name, data: await font(f as string), weight, style: "normal" as const }))));
export const uri = (b: Buffer, m: string) => `data:${m};base64,${b.toString("base64")}`;

/** Uitsnede op maat. Zonder ingesteld aandachtspunt: valt er links en rechts iets af, dan blijft het drukste deel van de foto staan; valt er boven en onder iets af, dan vooral onderaan, zodat gezichten in beeld blijven. */
export async function crop(buf: Buffer, w: number, h: number, focus?: { x: number; y: number }) {
  const im = sharp(buf, { failOn: "none" }).rotate(), m = await sharp(buf, { failOn: "none" }).metadata(); const flip = (m.orientation ?? 1) >= 5, W = flip ? m.height! : m.width!, H = flip ? m.width! : m.height!; const k = Math.max(w / W, h / H), rw = Math.ceil(W * k), rh = Math.ceil(H * k); if (!focus) { if (rh - h <= rh * 0.04) return im.resize(w, h, { fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer(); focus = { x: 0.5, y: ((rh - h) * 0.12 + h / 2) / rh }; } return im.resize(rw, rh).extract({ left: Math.round(Math.max(0, Math.min(rw - w, focus.x * rw - w / 2))), top: Math.round(Math.max(0, Math.min(rh - h, focus.y * rh - h / 2))), width: w, height: h }).jpeg({ quality: 88 }).toBuffer();
}
export const mix = (a: string, b: string, t: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Huiskleuren per toon; de tekstkleur wordt zo gekozen dat hij altijd goed leesbaar is. */
export function palette(p: Profile, tone: Design["tone"]) {
  const hex = (x: string | undefined, d: string) => (/^#[0-9a-f]{6}$/i.test(x ?? "") ? x! : d); const main = hex(p.primary, "#13517c"); const dark = hsl(main).l > 0.24 ? mix(main, "#04121f", 0.55) : main; const act = p.colors?.map((c) => c.hex).find((c) => hsl(c).l > 0.33 && hsl(c).l < 0.6 && hsl(c).s > 0.45) ?? mix(main, "#2a8fdc", 0.5);
  const bg = tone === "LICHT" ? "#ffffff" : tone === "KLEUR" ? main : dark; const ink = contrast(bg, "#ffffff") >= 4.5 ? "#ffffff" : dark; const btn = tone === "LICHT" ? main : "#ffffff"; return { bg, ink, soft: mix(bg, ink, 0.78), btn, btnInk: contrast(btn, "#ffffff") >= 4.5 ? "#ffffff" : dark, act, dark };
}
const CTA = Object.fromEntries(AD_OPTIONS.cta.map((c) => [c.value, c.label]));
export type RenderIn = { design: Design; cta: string; headline: string; photo?: Buffer | null; profile: Profile; format: Format };

/** Maakt de advertentieafbeelding. Hetzelfde beeld is te zien in het voorbeeld en gaat naar het platform. */
export async function renderAd({ design: d, cta, photo, profile, format }: RenderIn): Promise<Buffer> {
  const [W, H] = FORMATS[format]; const wide = W > H, u = (Math.min(W, H) / 1080) * (wide ? 1.22 : 1), tall = H / W > 1.5; const c = palette(profile, d.tone); const lay = photo ? d.layout : "HELDER"; const over = lay === "VOLBEELD";
  // Op verhalen en Reels blijven boven en onder vrij voor de knoppen van het platform.
  const top = tall ? 250 : 0, bot = tall ? 340 : 0; const pad = Math.round(64 * u);
  const [ph, pw] = over ? [H, W] : wide ? [H, Math.round(W * (lay === "HELDER" ? 0.4 : 0.48))] : lay === "HELDER" ? [Math.round(H * 0.4), W] : [Math.round(H * (tall ? 0.53 : H > W ? 0.55 : 0.5)), W]; const img = photo ? uri(await crop(photo, pw, ph, d.focus), "image/jpeg") : null;
  const lightLogo = over || c.ink === "#ffffff"; const logo = uri(await readFile(lightLogo ? assetPath("logo-wit.png") : assetPath("logo.png")), "image/png"); const lw = Math.round((wide ? 200 : 236) * u), lh = Math.round((lw * 355) / 896);
  const n = d.overlay.length, box = over ? W - 2 * pad : wide ? W - pw - 2 * pad : W - 2 * pad; const size = Math.round(Math.min((n > 34 ? 74 : n > 24 ? 86 : n > 15 ? 100 : 116) * u * (tall ? 1.05 : 1), box / 6.4)); const ink = over ? "#ffffff" : c.ink, soft = over ? "#e4eef6" : c.soft;
  // Zonder knoptekst (gewone berichten op sociale media) blijft de knop weg.
  const btn = !cta ? null : <div style={{ display: "flex", alignSelf: "flex-start", background: over ? "#ffffff" : c.btn, color: over ? c.dark : c.btnInk, fontFamily: "Tekst", fontWeight: 700, fontSize: 34 * u, padding: `${20 * u}px ${36 * u}px`, borderRadius: 999 }}>{d.phone && profile.phone ? `Bel ${profile.phone}` : CTA[cta] ?? "Meer informatie"}</div>;
  const words = <div style={{ display: "flex", flexDirection: "column" }}><div style={{ display: "flex", fontFamily: "Kop", fontWeight: 800, fontSize: size, lineHeight: 1.02, letterSpacing: "-0.025em", color: ink, textWrap: "balance" }}>{d.overlay}</div>{d.sub ? <div style={{ display: "flex", marginTop: 20 * u, fontFamily: "Tekst", fontWeight: 500, fontSize: 36 * u, lineHeight: 1.3, color: soft }}>{d.sub}</div> : null}</div>;
  // De boog verwijst naar de veeg van een trekker over glas: hét gebaar van het vak.
  const arc = (s: number, x: number, y: number, col: string, o: number) => <svg width={s} height={s} viewBox="0 0 400 400" style={{ position: "absolute", left: x, top: y, opacity: o }}><path d="M 20 380 A 360 360 0 0 1 380 20" fill="none" stroke={col} strokeWidth="26" strokeLinecap="round" /><path d="M 100 380 A 280 280 0 0 1 380 100" fill="none" stroke={col} strokeWidth="10" strokeLinecap="round" /></svg>;
  let el;
  if (over) el = <div style={{ display: "flex", width: W, height: H, position: "relative", background: c.dark }}><img src={img!} width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }} /><div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex", backgroundImage: `linear-gradient(180deg, ${c.dark}${tall ? "99" : "8c"} 0%, ${c.dark}00 30%, ${c.dark}00 42%, ${c.dark}e6 78%, ${c.dark}f5 100%)` }} /><div style={{ position: "absolute", left: pad, top: pad + top * 0.8, display: "flex" }}><img src={logo} width={lw} height={lh} /></div><div style={{ position: "absolute", left: pad, right: pad, bottom: pad + bot, display: "flex", flexDirection: "column", gap: 34 * u }}>{words}{btn}</div></div>;
  else if (wide) el = <div style={{ display: "flex", width: W, height: H, background: c.bg, position: "relative" }}>{!img && arc(H * 1.15, W - H * 0.95, H * 0.12, c.act, 0.5)}<div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: W - (img ? pw : W * 0.3), padding: pad }}><img src={logo} width={lw} height={lh} /><div style={{ display: "flex", flexDirection: "column", gap: 34 * u }}>{words}{btn}</div></div>{img && (lay === "KADER" ? <div style={{ display: "flex", width: pw, height: H, padding: pad * 0.7, paddingLeft: 0 }}><img src={img} width={pw - pad * 0.7} height={H - pad * 1.4} style={{ borderRadius: 40 * u, objectFit: "cover" }} /></div> : <img src={img} width={pw} height={H} style={{ objectFit: "cover" }} />)}</div>;
  else { const inner = H - (img ? ph : 0); el = <div style={{ display: "flex", flexDirection: "column", width: W, height: H, background: c.bg, position: "relative" }}>{!img && arc(W * 0.95, W * 0.3, H * 0.02, c.act, 0.5)}{img && lay !== "HELDER" && (lay === "KADER" ? <div style={{ display: "flex", width: W, height: ph, padding: pad * 0.7, paddingBottom: 0 }}><img src={img} width={W - pad * 1.4} height={ph - pad * 0.7} style={{ borderRadius: 44 * u, objectFit: "cover" }} /></div> : <div style={{ display: "flex", width: W, height: ph, position: "relative" }}><img src={img} width={W} height={ph} /></div>)}<div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: inner, padding: pad, paddingTop: img && lay !== "HELDER" ? pad * 0.8 : pad + top, paddingBottom: pad + (img && lay === "HELDER" ? 0 : bot) }}>{img && lay !== "HELDER" ? words : <div style={{ display: "flex", flexDirection: "column", gap: 44 * u }}><img src={logo} width={lw} height={lh} />{words}</div>}{img && lay !== "HELDER" ? <div style={{ display: "flex", alignItems: "center", justifyContent: btn ? "space-between" : "flex-start" }}>{btn}<img src={logo} width={lw * 0.92} height={lh * 0.92} /></div> : btn}</div>{img && lay === "HELDER" && <img src={img} width={W} height={ph} />}</div>; }
  const r = new ImageResponse(el, { width: W, height: H, fonts: await loadFonts() }); return sharp(Buffer.from(await r.arrayBuffer())).flatten({ background: c.bg }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}
/** De afbeelding van een opgeslagen advertentie. */
export async function renderStored(adId: string, format: Format) { const a = await db.ad.findUniqueOrThrow({ where: { id: adId }, include: { asset: true } }); const b = await db.adBrand.findFirst({ orderBy: { updatedAt: "desc" } }); return renderAd({ design: a.design as any, cta: a.cta, headline: a.headline, photo: a.asset?.kind === "IMAGE" ? await loadFile(a.asset.path) : null, profile: (b?.profile ?? {}) as Profile, format }); }
