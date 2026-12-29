import { keep } from "../claude/keep";
import { randomToken, sha256 } from "../crypto";
import { db } from "../db";
import { type Actor, bad, HttpError, why } from "../http";
import type { Draft } from "../modules/ai";
import { appUrl, audit, notify } from "../util";
import { STOCK, storeAsset } from "./assets";
import { get } from "./fetch";

// Beeld van buiten naar de beeldbank: via een openbare link of een eenmalige uploadlink. Wie het aanleverde blijft bewaard.
export const MAX_REMOTE = 100e6, MAX_UPLOAD = 50e6, MINUTES = 10;
export type Incoming = { url: string; alt?: string | null; ai?: boolean };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/mp4": "m4a" };
const nameOf = (url: string, alt: string | null | undefined, type: string) => { let n = ""; try { n = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? ""); } catch { /* onleesbare naam */ } if (/^[\w ()-]{1,120}\.(jpe?g|png|webp|heic|mp4|webm|mov|mp3|wav|m4a)$/i.test(n)) return n; const e = EXT[type.split(";")[0].trim().toLowerCase()]; return `${(alt?.trim() || n.replace(/\.\w+$/, "") || "beeld").slice(0, 80)}${e ? `.${e}` : ""}`; };
/** AI-beeld mag een AI-app zelf zo aanmelden. Eigen materiaal of een licentie bevestigt alleen een medewerker in het CRM. */
const claim = (ai: boolean | undefined, by: Actor) => ({ rights: ai ? "AI" : "ONBEVESTIGD", via: by.via?.app ?? null, by: by.via ? `${by.name} via ${by.via.app}` : by.name });
export async function addRemote(list: Incoming[], tags: string[], by: Actor, ip?: string) {
  const assets = [], failed: { url: string; error: string }[] = [];
  for (const i of list) { const clean = (() => { try { const u = new URL(i.url); return `${u.origin}${u.pathname}`.slice(0, 600); } catch { return i.url.slice(0, 200); } })(); try {
    const r = await get(i.url, { accept: "image/*,video/*,audio/*", max: MAX_REMOTE, timeout: 90000, https: true }); if (r.status !== 200) throw bad(`De link gaf melding ${r.status}. Controleer of hij openbaar is.`); const name = nameOf(r.url, i.alt, r.type);
    // Links van andere diensten bevatten vaak een tijdelijke toegangscode. Die hoort niet in de herkomst.
    assets.push(await storeAsset({ buf: r.buf, name, source: by.via ? "AI_APP" : "LINK", sourceUrl: clean, alt: i.alt ?? undefined, tags: [...tags, ...(STOCK.test(`${name} ${clean}`) ? ["mogelijk stockfoto"] : [])], ...claim(i.ai, by) }));
  } catch (e) { failed.push({ url: clean, error: why(e) }); } }
  if (assets.length) await audit(by, "TOEGEVOEGD", "ads", null, `${assets.length} bestand(en) via een link in de beeldbank gezet`, { ids: assets.map((a) => a.id), herkomst: assets.map((a) => a.sourceUrl) }, ip); return { assets, failed };
}
type Asset = Awaited<ReturnType<typeof storeAsset>>; const KIND: Record<string, [string, string]> = { IMAGE: ["foto", "foto's"], VIDEO: ["video", "video's"], AUDIO: ["muziekbestand", "muziekbestanden"] };
const count = (l: Asset[]) => { const n = new Map<string, number>(); for (const a of l) n.set(a.kind, (n.get(a.kind) ?? 0) + 1); return [...n].map(([k, v]) => `${v} ${KIND[k][v === 1 ? 0 : 1]}`).join(" en "); };
/** Kaart voor "Wacht op goedkeuring": wat is er binnengekomen en wat moet de gebruiker nog bevestigen. */
export function assetDraft(l: Asset[]): Draft { const open = l.filter((a) => a.rights === "ONBEVESTIGD"), one = l.length === 1; return { kind: "beeld", id: l[0].id, title: `${count(l)} toegevoegd aan de beeldbank`, details: [{ label: "Herkomst", value: [...new Set(l.map((a) => (a.sourceUrl ? new URL(a.sourceUrl).hostname : "Geüpload")))].join(", ") }, { label: "Aangemeld als", value: open.length === l.length ? "Rechten onbekend" : open.length ? "Deels AI-beeld" : "AI-beeld" }], todo: open.length ? [`Bevestig dat u ${one ? "dit bestand" : `deze ${open.length} bestanden`} mag gebruiken. Zonder bevestiging komt het nergens in.`] : [], links: [{ label: open.length ? "Bekijken en bevestigen" : "Bekijken", href: `/marketing/beeldbank${one ? `?beeld=${l[0].id}` : ""}` }], assets: l.filter((a) => a.kind === "IMAGE").slice(0, 8).map((a) => ({ id: a.id, alt: a.alt ?? a.name })) }; }

// ── Eenmalige uploadlink ──
export async function uploadLink(o: { alt?: string | null; ai?: boolean; tags?: string[] }, by: Actor, ip?: string) { const token = randomToken(32), u = await db.mediaUpload.create({ data: { tokenHash: sha256(token), userId: by.id!, linkId: by.via?.linkId, app: by.via?.app, alt: o.alt?.trim().slice(0, 300) || null, ai: !!o.ai, tags: o.tags ?? [], expiresAt: new Date(Date.now() + MINUTES * 60e3) } }); await audit(by, "UPLOADLINK", "ads", u.id, "Uploadlink voor de beeldbank gemaakt, tien minuten geldig", undefined, ip); return { page: appUrl(`/upload/${token}`), post: appUrl(`/api/v1/public/upload/${token}`), expiresAt: u.expiresAt }; }
export async function readUploadLink(token: string) { const u = await db.mediaUpload.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, name: true, active: true } } } }); if (!u || !u.user.active) throw new HttpError(404, "Deze uploadlink bestaat niet"); if (u.usedAt) throw new HttpError(410, "Deze uploadlink is al gebruikt. Vraag een nieuwe."); if (+u.expiresAt < Date.now()) throw new HttpError(410, "Deze uploadlink is verlopen. Vraag een nieuwe."); if (u.linkId && !(await db.mcpLink.count({ where: { id: u.linkId, revokedAt: null } }))) throw new HttpError(410, "De koppeling die deze link maakte, is ingetrokken."); return u; }
export async function useUploadLink(token: string, files: { name: string; data: Buffer }[], ip?: string) {
  const u = await readUploadLink(token); if (!files.length) throw bad("Kies een bestand"); if (files.length > 10) throw bad("Stuur hoogstens tien bestanden tegelijk"); if (!(await db.mediaUpload.updateMany({ where: { id: u.id, usedAt: null }, data: { usedAt: new Date() } })).count) throw new HttpError(410, "Deze uploadlink is al gebruikt. Vraag een nieuwe.");
  const by = u.app ? `${u.user.name} via ${u.app}` : u.user.name, out: Asset[] = []; try { for (const f of files) out.push(await storeAsset({ buf: f.data, name: f.name || "upload", source: "UPLOADLINK", alt: u.alt ?? undefined, tags: u.tags, rights: u.ai ? "AI" : "ONBEVESTIGD", via: u.app, by })); } catch (e) { if (!out.length) { await db.mediaUpload.update({ where: { id: u.id }, data: { usedAt: null } }); throw e; } }
  await db.mediaUpload.update({ where: { id: u.id }, data: { assetIds: out.map((a) => a.id) } }); await audit({ id: u.userId, name: by, role: "", perms: [] } as unknown as Actor, "TOEGEVOEGD", "ads", null, `${out.length} bestand(en) via een uploadlink in de beeldbank gezet`, { ids: out.map((a) => a.id) }, ip);
  if (u.linkId) await keep({ userId: u.userId, linkId: u.linkId, tool: "upload_link", kind: "CONCEPT", title: assetDraft(out).title, data: { draft: assetDraft(out) } }); if (!u.ai) await notify([u.userId], { title: `${count(out)} toegevoegd aan de beeldbank`, body: "Bevestig nog dat u dit mag gebruiken.", link: "/marketing/beeldbank" }); return out;
}
