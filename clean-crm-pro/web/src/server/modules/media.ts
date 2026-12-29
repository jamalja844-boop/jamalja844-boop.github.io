import { z } from "zod";
import { IMAGE_MODELS, IMAGE_RATIOS } from "@/shared/video";
import { addRemote, MAX_UPLOAD, readUploadLink, uploadLink, useUploadLink } from "../ads/intake";
import { quote } from "../costs";
import { db } from "../db";
import { bad, HttpError, route, type Ctx } from "../http";
import { checkImage, imageModels, imagePrice, orderImages } from "../images";
import { rateLimit } from "../redis";
import { readUpload } from "./crm";

// Beeld van buiten naar de beeldbank en AI-foto's.
const t = (m: number) => z.string().trim().max(m), tags = z.array(t(40)).max(10).default([]);
route("POST", "/ads/assets/link", "ads.write", async (c) => { const b = await c.body(z.object({ items: z.array(z.object({ url: z.url({ protocol: /^https?$/, error: "Geef een volledige link, met https://" }).max(3000), alt: t(300).nullish(), ai: z.boolean().default(false) })).min(1, "Geef minstens één link").max(10, "Hoogstens tien bestanden tegelijk"), tags })); if (!(await rateLimit(`beeldlink:${c.user.id}`, 60, 3600))) throw new HttpError(429, "U heeft het afgelopen uur veel bestanden toegevoegd. Probeer het later opnieuw."); return addRemote(b.items, b.tags, c.user, c.ip); }, "Beeld, video of muziek van een openbare https-link in de beeldbank zetten");
route("POST", "/ads/assets/upload-link", "ads.write", async (c) => { const b = await c.body(z.object({ alt: t(300).nullish(), ai: z.boolean().default(false), tags })); if (!(await rateLimit(`uploadlink:${c.user.id}`, 30, 3600))) throw new HttpError(429, "Er zijn het afgelopen uur al veel uploadlinks gemaakt"); return uploadLink(b, c.user, c.ip); }, "Eenmalige uploadlink maken, tien minuten geldig");

const guard = async (c: Ctx) => { if (!(await rateLimit(`upload:${c.ip}`, 40, 600))) throw new HttpError(429, "Te veel verzoeken. Wacht enkele minuten."); };
route("GET", "/public/upload/:token", "public", async (c) => { await guard(c); const u = await readUploadLink(c.params.token); return { alt: u.alt, ai: u.ai, app: u.app, name: u.user.name, expiresAt: u.expiresAt, max: MAX_UPLOAD / 1e6 }; }, "Eenmalige uploadlink bekijken");
route("POST", "/public/upload/:token", "public", async (c) => {
  await guard(c); await readUploadLink(c.params.token); if (Number(c.req.headers.get("content-length") ?? 0) > MAX_UPLOAD + 1e6) throw new HttpError(413, `Het bestand is te groot, hoogstens ${MAX_UPLOAD / 1e6} MB`);
  // Een formulier stuurt multipart. Een programma mag het bestand ook gewoon als inhoud van het verzoek sturen.
  const form = /^multipart\/form-data/i.test(c.req.headers.get("content-type") ?? ""), files = form ? (await readUpload(c)).files : [{ name: (c.req.headers.get("x-bestandsnaam") ?? "upload").replace(/[^\w. ()-]/g, "").slice(0, 120) || "upload", data: Buffer.from(await c.req.arrayBuffer()) }]; if (!files[0]?.data.length) throw bad("Er is geen bestand ontvangen"); if (files.some((f) => f.data.length > MAX_UPLOAD)) throw new HttpError(413, `Het bestand is te groot, hoogstens ${MAX_UPLOAD / 1e6} MB`);
  const l = await useUploadLink(c.params.token, files, c.ip); return { ok: true, bestanden: l.map((a) => ({ id: a.id, naam: a.name, soort: a.kind, rechten: a.rights === "AI" ? "AI-beeld" : "nog te bevestigen in het CRM" })) };
}, "Bestand sturen via een eenmalige uploadlink (multipart met veld file, of het bestand als inhoud)");

// ── AI-foto's ──
const ask = { prompt: t(700).min(10, "Beschrijf in een paar woorden wat er op de foto moet staan"), ratio: z.enum(IMAGE_RATIOS), count: z.number().int().min(1).max(4, "Hoogstens vier foto's tegelijk"), model: z.enum(IMAGE_MODELS.map((m) => m.key) as [string, ...string[]]), sourceId: z.string().max(40).nullish() };
route("GET", "/ads/images", "ads.read", async () => { const l = await db.imageOrder.findMany({ orderBy: { createdAt: "desc" }, take: 40 }); return { models: await imageModels(), orders: l.map(({ externalId: _e, ...x }) => ({ ...x, estimate: Number(x.estimate) })) }; }, "AI-foto's: modellen en bestellingen");
route("GET", "/ads/images/quote", "ads.read", async (c) => quote(imagePrice(c.q("model") ?? "", Math.min(4, Math.max(1, Number(c.q("count")) || 1)))), "Prijs vooraf en ruimte binnen het maandplafond");
route("POST", "/ads/images/check", "ads.write", async (c) => { const r = await checkImage(await c.body(z.object(ask))); return r.price; }, "AI-foto controleren zonder te bestellen");
route("POST", "/ads/images", "ads.write", async (c) => { const b = await c.body(z.object({ ...ask, akkoord: z.literal(true, { error: "Geef eerst akkoord voor de kosten" }), cost: z.number().min(0) })); if (!(await rateLimit(`foto:${c.user.id}`, 40, 3600))) throw new HttpError(429, "U heeft het afgelopen uur al veel foto's laten maken. Probeer het later opnieuw."); const l = await orderImages(b, c.user, c.ip); return { ok: true, ids: l.map((x) => x.id) }; }, "AI-foto's laten maken na akkoord op de prijs");
