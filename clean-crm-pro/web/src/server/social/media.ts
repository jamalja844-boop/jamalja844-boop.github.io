import sharp from "sharp";
import type { SocialPost } from "@/generated/prisma/client";
import { FORMATS } from "@/shared/ads";
import { ratioOf, type Media } from "@/shared/social";
import { crop, renderAd } from "../ads/render";
import type { Profile } from "../ads/site";
import { brand } from "../ads/campaign";
import { signToken, readToken } from "../crypto";
import { db } from "../db";
import { loadFile } from "../files";
import { bad } from "../http";
import { appUrl } from "../util";

/** Of er een AI-stem, AI-presentator of AI-beeld in de video zit. De netwerken vragen om dat te melden. */
const videoAI = async (id: string) => { const { loadVideo, state } = await import("../video/project"); return (await state(await loadVideo(id))).ai.length > 0; };
type Look = Pick<SocialPost, "format" | "ratio" | "assetIds" | "videoId" | "design">;
/** Foto's en video van een bericht, in de gekozen volgorde. Een beeld met tekst telt als eerste foto. */
export async function mediaOf(p: Look) {
  const rows = p.assetIds.length ? await db.adAsset.findMany({ where: { id: { in: p.assetIds } } }) : []; const assets = p.assetIds.map((id) => rows.find((r) => r.id === id)).filter((x): x is (typeof rows)[number] => !!x); const v = p.videoId ? await db.videoProject.findUnique({ where: { id: p.videoId } }) : null; const clip = assets.find((a) => a.kind === "VIDEO") ?? null, photos = assets.filter((a) => a.kind === "IMAGE");
  const info: Media = v ? { kind: "VIDEO", count: 1, seconds: v.duration ? Number(v.duration) : v.seconds } : clip ? { kind: "VIDEO", count: 1, seconds: clip.seconds ? Number(clip.seconds) : null, width: clip.width, height: clip.height } : photos.length || p.design ? { kind: "FOTO", count: Math.max(1, photos.length) } : { kind: "GEEN", count: 0 };
  const rights = assets.filter((a) => a.rights === "ONBEVESTIGD"); return { info, video: v, clip, photos, rights, ai: assets.some((a) => a.rights === "AI") || !!v && (await videoAI(v.id)), missing: p.assetIds.length - assets.length };
}
/** Het beeld precies zoals het geplaatst wordt: JPEG, op maat van het netwerk. */
export async function postImage(p: Look, n = 0): Promise<Buffer> {
  const f = ratioOf(p.format, p.ratio), [w, h] = FORMATS[f]; const { photos } = await mediaOf(p); const a = photos[n]; if (n === 0 && p.design) return renderAd({ design: p.design as any, cta: "", headline: "", photo: a ? await loadFile(a.path) : null, profile: ((await brand())?.profile ?? {}) as Profile, format: f }); if (!a) throw bad("Deze foto bestaat niet meer");
  return sharp(await crop(await loadFile(a.path), w, h)).flatten({ background: "#ffffff" }).toColorspace("srgb").jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}
export async function postVideo(p: Look): Promise<{ data: Buffer; mime: string }> { const { video, clip } = await mediaOf(p); if (p.videoId) { if (!video?.path) throw bad("De video is nog niet klaar"); return { data: await loadFile(video.path), mime: "video/mp4" }; } if (!clip) throw bad("De video bestaat niet meer"); return { data: await loadFile(clip.path), mime: clip.mime }; }

/** Instagram en Metricool halen beelden zelf op. Daarvoor moet het CRM via HTTPS vanaf internet bereikbaar zijn. */
export const publicReady = () => { try { const u = new URL(appUrl()); return process.env.SOCIAL_LOCAL_MEDIA === "1" || (u.protocol === "https:" && !/^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname)); } catch { return false; } };
type Tok = { p: string; n: number | "v" };
/** Een tijdelijke link naar precies één beeld. Na 48 uur werkt hij niet meer. */
export const mediaUrl = (postId: string, n: number | "v") => appUrl(`/api/v1/public/media/${signToken("media", { p: postId, n } satisfies Tok, 48 * 3600)}/${n === "v" ? "video.mp4" : `beeld-${n + 1}.jpg`}`);
export const readMedia = (t: string) => readToken<Tok>("media", t);
