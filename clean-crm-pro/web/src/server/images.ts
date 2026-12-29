import sharp from "sharp";
import { promptBlock } from "@/shared/honest";
import { IMAGE_MODELS, imageModel, type ImageRatio, PROVIDER_INFO, usd } from "@/shared/video";
import { FORMATS } from "@/shared/ads";
import { storeAsset } from "./ads/assets";
import { crop } from "./ads/render";
import { approved, book, quote, settleCost, voidCost } from "./costs";
import { randomToken } from "./crypto";
import { db } from "./db";
import { loadFile } from "./files";
import { type Actor, bad, notFound, why } from "./http";
import { publish } from "./redis";
import { audit, notify } from "./util";
import { mayGoToAI } from "./video/project";
import { fetchResult, key, pollClip, ProviderError, startImage } from "./video/providers";

// AI-foto's voor de beeldbank. Tekst, logo en telefoonnummer tekent het CRM er zelf overheen; de AI maakt alleen het beeld.
const RULES = "Realistic photograph with natural light. No text, letters, numbers, logos, brand names, watermarks or phone numbers anywhere in the image. Do not depict any real, well-known or identifiable person. Clean, safe and believable cleaning work in the Netherlands.";
export const fullPrompt = (p: string) => `${p.trim().slice(0, 700)}\n\n${RULES}`;
export const imagePrice = (model: string, count: number) => { const m = imageModel(model); if (!m) throw bad("Kies een geldig fotomodel"); return m.each * count; };
export async function imageModels() { const on = Object.fromEntries(await Promise.all([...new Set(IMAGE_MODELS.map((m) => m.provider))].map(async (p) => [p, !!(await key(p))]))); return IMAGE_MODELS.map(({ sizes: _s, size: _z, ...m }) => ({ ...m, on: !!on[m.provider] })); }
export type ImageAsk = { prompt: string; ratio: ImageRatio; count: number; model: string; sourceId?: string | null };
/** Alle controles die ook al kunnen voordat iemand akkoord geeft. */
export async function checkImage(o: ImageAsk) { const m = imageModel(o.model); if (!m) throw bad("Kies een geldig fotomodel"); if (!(await key(m.provider))) throw bad(`${PROVIDER_INFO[m.provider].label} is nog niet gekoppeld. Vul de API-sleutel in bij Instellingen, Videostudio.`); const no = promptBlock(o.prompt); if (no) throw bad(no); const src = o.sourceId ? await db.adAsset.findUnique({ where: { id: o.sourceId } }) : null; if (o.sourceId && !src) throw notFound("Deze voorbeeldfoto bestaat niet meer"); if (src) mayGoToAI(src); return { m, src, price: await quote(imagePrice(o.model, o.count)) }; }
export async function orderImages(o: ImageAsk & { akkoord: boolean; cost: number }, by: Actor, ip?: string) {
  const { m } = await checkImage(o), batch = randomToken(9); const l = await approved({ amount: imagePrice(o.model, o.count), given: o.cost, akkoord: o.akkoord, same: ["foto", by.id, o.model, o.ratio, o.count, o.prompt.trim(), o.sourceId ?? null] }, async () => { const out = []; for (let i = 0; i < o.count; i++) { const x = await db.imageOrder.create({ data: { batch, provider: m.provider, model: m.key, prompt: o.prompt.trim(), ratio: o.ratio, sourceId: o.sourceId || null, estimate: m.each, approvedBy: by.name, createdBy: by.id } }); await book(x.id, { provider: m.provider, kind: "FOTO", label: o.prompt.trim().slice(0, 120), estimate: m.each, by: by.name }); out.push(x); } return out; });
  await audit(by, "BESTELD", "ads", null, `${PROVIDER_INFO[m.provider].label}: ${o.count} AI-foto${o.count === 1 ? "" : "'s"} voor hoogstens ${usd(o.cost)}`, { model: m.key, omschrijving: o.prompt.slice(0, 300) }, ip); if (!process.env.INLINE_EVENTS) { const { queue } = await import("./events"); for (const x of l) await queue().add("fotobestelling", { id: x.id }, { removeOnComplete: 50, removeOnFail: 50, attempts: 1 }); } await publish(["ads"]); return l;
}
const tell = async (batch: string) => { const l = await db.imageOrder.findMany({ where: { batch } }); if (l.some((x) => ["WACHT", "START", "BEZIG"].includes(x.status))) return; const good = l.filter((x) => x.status === "KLAAR").length, bad_ = l.find((x) => x.status === "FOUT"); await notify([l[0].createdBy], { title: good ? `${good === 1 ? "Uw AI-foto is" : `${good} AI-foto's zijn`} klaar` : "De AI-foto is niet gelukt", body: good ? l[0].prompt.slice(0, 120) : bad_?.error ?? undefined, link: "/marketing/beeldbank" }); };
async function fail(id: string, error: string) { const x = await db.imageOrder.update({ where: { id }, data: { status: "FOUT", error, finishedAt: new Date() } }); if (!x.externalId) await voidCost(id); await tell(x.batch); await publish(["ads"]); }
async function finish(id: string, buf: Buffer, cost?: number) {
  const x = await db.imageOrder.findUniqueOrThrow({ where: { id } }), m = imageModel(x.model); const [w, h] = FORMATS[x.ratio as ImageRatio], meta = await sharp(buf).metadata(), k = Math.min(meta.width! / w, meta.height! / h); const out = await sharp(await crop(buf, Math.round(w * Math.max(1, k)), Math.round(h * Math.max(1, k)))).jpeg({ quality: 92 }).toBuffer();
  const a = await storeAsset({ buf: out, name: `AI-foto ${x.prompt.slice(0, 60)}.jpg`, source: "AI", alt: x.prompt.slice(0, 160), tags: ["ai-foto"], rights: "AI", license: m ? `${PROVIDER_INFO[m.provider].label}, ${m.label}` : x.model, by: x.approvedBy ?? "Automatisch" });
  await db.imageOrder.update({ where: { id }, data: { status: "KLAAR", assetId: a.id, error: null, finishedAt: new Date() } }); if (cost != null) await settleCost(id, cost); await tell(x.batch); await publish(["ads"]);
}
/** Voert een goedgekeurde bestelling uit. De status gaat eerst op START, zodat een onderbreking nooit tot dubbel bestellen leidt. */
export async function startImageOrder(id: string) {
  if (!(await db.imageOrder.updateMany({ where: { id, status: "WACHT" }, data: { status: "START" } })).count) return; const x = await db.imageOrder.findUniqueOrThrow({ where: { id } });
  try { const src = x.sourceId ? await db.adAsset.findUnique({ where: { id: x.sourceId } }) : null; if (x.sourceId && !src) throw new ProviderError("De voorbeeldfoto is verwijderd"); const image = src ? await sharp(await loadFile(src.path)).rotate().resize(1536, 1536, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer() : null; const r = await startImage({ model: x.model, prompt: fullPrompt(x.prompt), ratio: x.ratio as ImageRatio, image }); await db.imageOrder.update({ where: { id }, data: { status: "BEZIG", externalId: r.externalId ?? `direct-${id}` } }); if (r.estimate != null) await settleCost(id, r.estimate); if (r.data || r.url) await finish(id, r.data ?? (await fetchResult(x.provider as "GOOGLE", r.url!))); } catch (e) { await fail(id, why(e)); }
}
export async function pollImages() {
  for (const x of await db.imageOrder.findMany({ where: { status: "START", createdAt: { lt: new Date(Date.now() - 12 * 60e3) } } })) await fail(x.id, `De bestelling is onderbroken. Kijk in uw account bij ${PROVIDER_INFO[x.provider as "GOOGLE"].label} of er kosten zijn gemaakt voordat u opnieuw bestelt.`); for (const x of await db.imageOrder.findMany({ where: { status: "WACHT", createdAt: { lt: new Date(Date.now() - 60e3) } } })) await startImageOrder(x.id);
  for (const x of await db.imageOrder.findMany({ where: { status: "BEZIG", externalId: { not: null } }, take: 30 })) { const old = +x.createdAt < Date.now() - 3600e3; if (x.externalId!.startsWith("direct-") || x.provider === "GOOGLE") { if (old) await fail(x.id, "De foto is niet opgehaald. Kijk in uw account bij Google of er kosten zijn gemaakt."); continue; } try { const r = await pollClip("RUNWAY", x.externalId!); if (r.state === "FOUT") await fail(x.id, (r.error ?? "Niet gelukt").replaceAll("video", "foto")); else if (r.state === "KLAAR") await finish(x.id, r.data ?? (await fetchResult("RUNWAY", r.url!)), r.cost); else if (old) await fail(x.id, "De dienst is na een uur nog niet klaar. Kijk in uw account bij de dienst."); } catch (e) { if (e instanceof ProviderError && !e.final && !old) continue; await fail(x.id, why(e)); } }
}
