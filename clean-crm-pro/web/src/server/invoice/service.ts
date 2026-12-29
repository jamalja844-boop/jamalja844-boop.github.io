import { gunzipSync, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { db, type Tx } from "../db";
import { bad, HttpError } from "../http";
import { loadFile, removeFile, saveFile } from "../files";
import { getSetting } from "../settings";
import { withLock } from "../redis";
import { D } from "@/shared/calc";
import { designKey, validIban, validVat, VERLEGD } from "@/shared/invoice";
import { unprintable } from "./canvas";
import { chosen, compose, partyOf, type Party, pdfOf, type Settings, svgOf, withDefaults } from "./model";
import { oldPdf } from "./legacy";

/** Velden die alleen voor intern gebruik zijn. */
export const HIDDEN = { snapshot: true, pdfPath: true, previewPath: true, pdfHash: true, requestId: true, sendKey: true } as const;
export type Miss = { text: string; where: "bedrijf" | "klant" | "factuur"; field?: string };
const hash = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const monthOf = (p?: string | null) => (p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p) ? { from: new Date(p + "-01T00:00:00Z"), to: new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)), 0)) } : null);
/** Een maandfactuur van vóór deze versie heeft alleen een periode; dan is de uitvoering die maand. */
export const withService = <T extends { serviceFrom?: Date | null; serviceTo?: Date | null; period?: string | null }>(i: T): T => { if (i.serviceFrom) return i; const m = monthOf(i.period); return m ? { ...i, serviceFrom: m.from, serviceTo: m.to } : i; };

/** Wat er volgens de Belastingdienst nog ontbreekt. Zolang deze lijst niet leeg is, wordt een factuur niet definitief. */
export function legalCheck(inv: any, who: Party): { missing: Miss[]; warnings: string[] } {
  const i = withService(inv), m: Miss[] = [], w: string[] = [], c = who.customer, b = who.company, credit = i.kind === "CREDIT"; const box = (s?: string | null) => /^\s*(postbus|antwoordnummer)\b/i.test(s ?? "");
  for (const [k, l] of [["name", "de naam"], ["street", "het adres"], ["postcode", "de postcode"], ["city", "de plaats"], ["kvk", "het KvK-nummer"], ["vat", "het btw-id"]] as const) if (!b[k]) m.push({ text: `Vul ${l} van uw bedrijf in`, where: "bedrijf", field: k });
  if (b.vat && !validVat(b.vat)) m.push({ text: "Het btw-id van uw bedrijf klopt niet. Het ziet eruit als NL123456789B01", where: "bedrijf", field: "vat" }); if (box(b.street)) m.push({ text: "Vul het vestigingsadres van uw bedrijf in. Een postbus alleen is niet genoeg", where: "bedrijf", field: "street" });
  for (const [k, l] of [["name", "de naam"], ["street", "het adres"], ["postcode", "de postcode"], ["city", "de plaats"]] as const) if (!c[k]) m.push({ text: `Vul ${l} van de klant in`, where: "klant", field: k }); if (box(c.street)) m.push({ text: "Vul het vestigingsadres van de klant in. Een postbus alleen is niet genoeg", where: "klant", field: "street" });
  if (!i.lines?.length) m.push({ text: "Voeg minimaal één regel toe", where: "factuur", field: "lines" }); (i.lines ?? []).forEach((l: any, n: number) => { if (!String(l.description ?? "").trim()) m.push({ text: `Vul bij regel ${n + 1} in welke dienst u heeft geleverd`, where: "factuur", field: "lines" }); if (D(l.quantity).isZero()) m.push({ text: `Vul bij regel ${n + 1} het aantal in`, where: "factuur", field: "lines" }); });
  // Een creditfactuur is een wijziging van een eerdere factuur en mag naar die factuur verwijzen.
  if (credit) { if (!i.creditOf?.number && !i.serviceFrom) m.push({ text: "Vul de datum of periode van de uitvoering in", where: "factuur", field: "serviceFrom" }); } else if (!i.serviceFrom) m.push({ text: "Vul de datum of periode van de uitvoering in", where: "factuur", field: "serviceFrom" });
  if (i.serviceFrom && i.serviceTo && new Date(i.serviceTo) < new Date(i.serviceFrom)) m.push({ text: "De einddatum van de uitvoering ligt vóór de begindatum", where: "factuur", field: "serviceTo" });
  if (i.reverseCharge) { if (!c.vat) m.push({ text: `${VERLEGD}: vul het btw-id van de klant in`, where: "klant", field: "vat" }); else if (!validVat(c.vat)) m.push({ text: `${VERLEGD}: het btw-id van de klant klopt niet`, where: "klant", field: "vat" }); if (c.type === "PARTICULIER") m.push({ text: `${VERLEGD} kan niet bij een particuliere klant`, where: "factuur", field: "reverseCharge" }); }
  if (!credit) { if (!b.iban) w.push("Er is nog geen IBAN ingevuld bij Instellingen. Daarom staat er geen rekeningnummer en geen betaal-QR op de factuur."); else if (!validIban(b.iban)) w.push("Het IBAN bij Instellingen klopt niet. Daarom staat er geen betaal-QR op de factuur."); }
  const odd = unprintable([c.name, c.street, c.city, i.reference, i.notes, ...(i.lines ?? []).map((l: any) => l.description)].filter(Boolean).join(" ")); if (odd.length) w.push(`Deze tekens kunnen niet op de factuur en worden weggelaten: ${odd.join(" ")}`);
  return { missing: m, warnings: w };
}
export const blocked = (m: Miss[]) => new HttpError(400, `De factuur is nog niet compleet. ${m.map((x) => x.text).join(". ")}.`, { missing: m });

export const designSettings = async (): Promise<Settings> => withDefaults(await getSetting("invoiceDesign"));
/** Alles wat nodig is om een concept te tonen. `seen` is een afdruk van de inhoud: verandert er iets na het voorbeeld, dan klopt die niet meer. */
export async function draft(i: any, o: { design?: string | null; settings?: Settings } = {}) {
  const st = o.settings ?? (await designSettings()), who = partyOf(await getSetting("company"), i.customer), key = chosen(st, o.design, i.design, i.customer.invoiceDesign), inv = withService({ ...i, customer: undefined }); const x = await compose(inv, who, st, key); const { logo, ...rest } = x.doc;
  return { x, who, st, key, seen: hash(JSON.stringify([designKey(key), st.accent, st.font, st.logo, st.showLogo, rest, logo?.key, i.customerId])).slice(0, 32), check: legalCheck(i, who) };
}
const pack = (pages: string[]) => gzipSync(Buffer.from(JSON.stringify(pages)), { level: 9 });
/** Legt bij definitief maken de PDF, het voorbeeld, het ontwerp en alle gegevens van dat moment vast. */
export async function freeze(tx: Tx, i: any): Promise<string[]> {
  const st = await designSettings(), who = partyOf(await getSetting("company"), i.customer), key = chosen(st, i.design, i.customer.invoiceDesign), inv = withService({ ...i, customer: undefined }), x = await compose(inv, who, st, key), pdf = await pdfOf(x); const files = [await saveFile(pdf)]; files.push(await saveFile(pack(svgOf(x)))); const { favorites, ...design } = st;
  await tx.invoice.update({ where: { id: i.id }, data: { pdfPath: files[0], previewPath: files[1], pdfHash: hash(pdf), finalizedAt: new Date(), design: designKey(key), serviceFrom: inv.serviceFrom, serviceTo: inv.serviceTo, snapshot: { ...who, design: { ...design, layout: key.layout, color: key.color } } as any } }); return files;
}
export const dropFiles = (f: string[]) => Promise.all(f.map((p) => removeFile(p).catch(() => {})));
async function stored(i: { number: string | null; pdfPath: string | null; pdfHash: string | null }) { let b: Buffer; try { b = await loadFile(i.pdfPath!); } catch { throw new HttpError(500, `De opgeslagen PDF van factuur ${i.number} is niet gevonden. Zet een back-up terug.`); } if (i.pdfHash && hash(b) !== i.pdfHash) throw new HttpError(500, `De opgeslagen PDF van factuur ${i.number} is beschadigd. Zet een back-up terug.`); return b; }
const sentCopy = async (id: string, number: string) => { const d = await db.document.findFirst({ where: { entity: "invoices", entityId: id, category: "FACTUUR", mime: "application/pdf", name: { contains: number } }, orderBy: { createdAt: "asc" } }); return d ? loadFile(d.path).catch(() => null) : null; };
/** De PDF van een factuur: vastgelegd als hij definitief is, vers opgemaakt zolang het een concept is. */
export async function invoicePdf(i: any): Promise<Buffer> { if (i.pdfPath) return stored(i); if (i.status === "CONCEPT") return pdfOf((await draft(i)).x); return (i.source === "CRM" && (await sentCopy(i.id, i.number))) || oldPdf(i); }
/** Voorbeeld als pagina's. Leeg bij facturen van vóór de ontwerpen: die hebben alleen een PDF. */
export async function frozenPages(i: { previewPath: string | null }): Promise<string[]> { return i.previewPath ? JSON.parse(gunzipSync(await loadFile(i.previewPath)).toString()) : []; }
/**
 * Legt facturen van vóór deze versie eenmalig vast zoals ze nu zijn, zodat een later adres of ontwerp ze niet meer verandert.
 * Is de factuur ooit verstuurd, dan telt de PDF die de klant toen kreeg. De factuur zelf wordt niet gewijzigd.
 */
export async function freezeOld(limit = 5000): Promise<number> {
  return (await withLock("facturen:vastleggen", 1800, async () => { let n = 0; const rows = await db.invoice.findMany({ where: { status: { not: "CONCEPT" }, source: "CRM", number: { not: null }, pdfPath: null }, select: { id: true }, orderBy: { date: "asc" }, take: limit }); if (!rows.length) return 0; const co = await getSetting("company");
    for (const { id } of rows) { try { const i: any = await db.invoice.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, customer: { include: { contacts: { orderBy: { isPrimary: "desc" } } } }, creditOf: { select: { number: true, date: true } } } }); if (!i) continue; const pdf = (await sentCopy(id, i.number)) ?? (await oldPdf(i)), path = await saveFile(pdf), snap = JSON.stringify({ ...partyOf(co, i.customer), design: { layout: "oud" }, bewaardOp: new Date().toISOString() }); const c = await db.$executeRaw`UPDATE "Invoice" SET "pdfPath"=${path}, "pdfHash"=${hash(pdf)}, "snapshot"=${snap}::jsonb WHERE id=${id} AND "pdfPath" IS NULL`; if (c) n++; else await removeFile(path); } catch (e) { console.error("Factuur vastleggen mislukt", id, e instanceof Error ? e.message : e); } }
    return n; })) ?? 0;
}
/** Haalt de laatste stand van een concept op met een slot op de rij, zodat wijzigen en definitief maken elkaar nooit kruisen. */
export async function lockDraft(tx: Tx, id: string, msg = "Een definitieve factuur kan niet worden gewijzigd. Maak een creditfactuur.") { await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id} FOR UPDATE`; const s = await tx.invoice.findUnique({ where: { id }, select: { status: true } }); if (!s) throw new HttpError(404, "Factuur niet gevonden"); if (s.status !== "CONCEPT") throw bad(msg); }
