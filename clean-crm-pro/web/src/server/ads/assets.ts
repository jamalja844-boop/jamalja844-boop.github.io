import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { bad, why } from "../http";
import { db } from "../db";
import { loadFile, saveFile } from "../files";
import { publish } from "../redis";
import { get } from "./fetch";
import type { Profile } from "./site";

const run = promisify(execFile);
/** Bestandsnamen die op een beeldbank wijzen: daar moet de gebruiker de licentie van controleren. */
export const STOCK = /unsplash|shutterstock|istock|gettyimages|freepik|pexels|pixabay|adobestock|depositphotos|dreamstime|123rf/i;
export type Probe = { seconds: number; width?: number; height?: number; audio: boolean; video: boolean };
export async function probe(path: string): Promise<Probe> { const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", path], { timeout: 30000 }).catch(() => { throw bad("Dit bestand kan niet worden gelezen"); }); const j = JSON.parse(stdout); const v = j.streams?.find((s: any) => s.codec_type === "video"); return { seconds: Number(j.format?.duration ?? 0), width: v?.width, height: v?.height, video: !!v, audio: !!j.streams?.some((s: any) => s.codec_type === "audio") }; }
export async function withTmp<T>(fn: (dir: string) => Promise<T>) { const d = await mkdtemp(join(tmpdir(), "clean-")); try { return await fn(d); } finally { await rm(d, { recursive: true, force: true }); } }
/** Kijkt naar de inhoud van het bestand, niet naar de naam of het opgegeven type. */
async function inspect(buf: Buffer, name: string) {
  // Tekstbestanden zoals SVG, HTML en XML kunnen code bevatten en gaan niet naar de beeldbewerking.
  if (/^\s*</.test(buf.subarray(0, 256).toString("latin1").replace(/^\u00ef\u00bb\u00bf/, ""))) throw bad(`${name}: gebruik een foto (JPG, PNG, WebP), video (MP4, WebM) of geluid (MP3, WAV, M4A)`);
  const m = await sharp(buf).metadata().catch(() => null); if (m?.width && m.height && ["jpeg", "png", "webp", "heif"].includes(m.format!)) { const big = Math.max(m.width, m.height) > 2600; const keep = !big && m.format !== "heif" && !m.orientation; const out = keep ? { data: buf, info: { width: m.width, height: m.height } } : await sharp(buf).rotate().resize(2600, 2600, { fit: "inside", withoutEnlargement: true }).toFormat(m.hasAlpha ? "png" : "jpeg", { quality: 90 }).toBuffer({ resolveWithObject: true }); return { kind: "IMAGE", mime: keep ? `image/${m.format}` : m.hasAlpha ? "image/png" : "image/jpeg", buf: out.data, width: out.info.width, height: out.info.height, seconds: null }; }
  const h = buf.subarray(0, 12); const mp4 = h.toString("latin1", 4, 8) === "ftyp", webm = h.readUInt32BE(0) === 0x1a45dfa3, mp3 = h.toString("latin1", 0, 3) === "ID3" || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0), wav = h.toString("latin1", 0, 4) === "RIFF" && h.toString("latin1", 8, 12) === "WAVE"; if (!mp4 && !webm && !mp3 && !wav) throw bad(`${name}: gebruik een foto (JPG, PNG, WebP), video (MP4, WebM) of geluid (MP3, WAV, M4A)`);
  return withTmp(async (d) => { const p = join(d, "in"); await writeFile(p, buf); const i = await probe(p); if (!i.video && !i.audio) throw bad(`${name} bevat geen beeld of geluid`); return { kind: i.video ? "VIDEO" : "AUDIO", mime: i.video ? (webm ? "video/webm" : "video/mp4") : mp3 ? "audio/mpeg" : wav ? "audio/wav" : "audio/mp4", buf, width: i.width ?? null, height: i.height ?? null, seconds: Math.round(i.seconds * 100) / 100 }; });
}
export async function storeAsset(o: { buf: Buffer; name: string; source: string; sourceUrl?: string; alt?: string; tags?: string[]; rights?: string; license?: string | null; by: string; via?: string | null; people?: string }) {
  if (!o.buf.length) throw bad(`${o.name} is leeg`); if (o.buf.length > 120e6) throw bad(`${o.name} is groter dan 120 MB`); const f = await inspect(o.buf, o.name); if (f.kind === "IMAGE" && Math.min(f.width!, f.height!) < 300) throw bad(`${o.name} is te klein voor een advertentie (minimaal 300 pixels)`); const rights = o.rights && o.rights !== "ONBEVESTIGD" ? o.rights : "ONBEVESTIGD"; const a = await db.adAsset.create({ data: { kind: f.kind, name: o.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 160), mime: f.mime, path: await saveFile(f.buf), size: f.buf.length, width: f.width, height: f.height, seconds: f.seconds, source: o.source, sourceUrl: o.sourceUrl, alt: o.alt?.slice(0, 300), tags: o.tags ?? [], rights, license: o.license, createdBy: o.by, via: o.via, people: o.people, ...(rights !== "ONBEVESTIGD" && { rightsBy: o.by, rightsAt: new Date(), rightsVia: o.via }) } }); await publish(["ads"]); return a;
}
/** Haalt gekozen beelden van de eigen website op. De rechten blijven onbevestigd tot de gebruiker ze controleert. */
export async function importFromSite(urls: string[], by: string) {
  const b = await db.adBrand.findFirst({ orderBy: { createdAt: "asc" } }); const imgs = ((b?.profile ?? {}) as Profile).images ?? []; const out = [], failed: { url: string; error: string }[] = [];
  for (const u of [...new Set(urls)]) { const i = imgs.find((x) => x.url === u); if (!i) { failed.push({ url: u, error: "Dit beeld staat niet in het profiel van uw website" }); continue; } const old = await db.adAsset.findFirst({ where: { sourceUrl: u } }); if (old) { out.push(old); continue; } try { const r = await get(u, { accept: i.video ? "video/*,*/*" : "image/*,*/*", max: 120e6, timeout: 60000 }); if (r.status !== 200) throw new Error(`De website gaf melding ${r.status}`); const name = decodeURIComponent(new URL(u).pathname.split("/").pop() || "beeld"); out.push(await storeAsset({ buf: r.buf, name, source: "WEBSITE", sourceUrl: u, alt: i.alt, tags: STOCK.test(name) ? ["mogelijk stockfoto"] : [], by })); } catch (e) { failed.push({ url: u, error: why(e) }); } }
  return { assets: out, failed };
}
const g = globalThis as unknown as { __thumbs?: Map<string, Buffer>; __bases?: Map<string, Promise<Buffer>> }; const thumbs = (g.__thumbs ??= new Map()), bases = (g.__bases ??= new Map());
/** Verkleinde beelden in het geheugen. Hetzelfde beeld in meerdere maten wordt één keer gemaakt, ook bij gelijktijdige verzoeken. */
export async function thumb(id: string, buf: () => Promise<Buffer>, w: number) {
  const k = `${id}:${w}`, hit = thumbs.get(k); if (hit) return hit; let base = bases.get(id); if (!base) { base = buf(); bases.set(id, base); base.catch(() => bases.delete(id)); if (bases.size > 40) bases.delete(bases.keys().next().value!); }
  const b = await sharp(await base).resize(w, undefined, { withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(); thumbs.set(k, b); if (thumbs.size > 400) thumbs.delete(thumbs.keys().next().value!); return b;
}
export { readFile };
/** Klein stilstaand beeld van een foto of video, als JPEG. */
export async function assetPicture(a: { id: string; kind: string; path: string }, w: number): Promise<Buffer> { const { grab } = a.kind === "VIDEO" ? await import("../video/render") : { grab: null }; const b = await thumb(`klein:${a.id}`, async () => { const f = await loadFile(a.path); return grab ? grab(f, 0.3) : f; }, w); return sharp(b).flatten({ background: "#ffffff" }).jpeg({ quality: 72 }).toBuffer(); }
