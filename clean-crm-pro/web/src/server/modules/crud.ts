import { z } from "zod";
import { db } from "../db";
import { ENTITIES, type Entity, type Field } from "@/shared/entities";
import { OPTIONS } from "@/shared/constants";
import { bad, Ctx, notFound, plain, route } from "../http";
import { audit, activity, dateOnly, diff, notify } from "../util";
import { publish } from "../redis";
import { encrypt, decrypt, randomToken } from "../crypto";
import { nextNumber } from "../settings";
import { exportTable } from "../export";
import { emit } from "../events";

const emptyNull = (v: unknown) => (v === "" || v === undefined ? null : v);
function fieldSchema(f: Field): z.ZodType {
  const L = f.label;
  const num = z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number({ error: `${L}: vul een getal in` }).min(f.min ?? -1e12, `${L} moet minimaal ${f.min ?? 0} zijn`).max(f.max ?? 1e12, `${L} mag maximaal ${f.max} zijn`).nullable());
  const base: Record<string, () => z.ZodType> = {
    number: () => num, money: () => num,
    bool: () => z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean()),
    date: () => z.preprocess(emptyNull, z.string().regex(/^\d{4}-\d{2}-\d{2}/, `${L}: ongeldige datum`).transform((s) => new Date(s.slice(0, 10) + "T00:00:00Z")).nullable()),
    datetime: () => z.preprocess(emptyNull, z.coerce.date({ error: `${L}: ongeldige datum of tijd` }).nullable()),
    tags: () => z.preprocess((v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v ?? []), z.array(z.string().max(60)).max(50)),
    email: () => z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() || null : v ?? null), z.email(`${L} is geen geldig e-mailadres`).nullable()),
    items: () => z.array(z.record(z.string(), z.any())).max(500), availability: () => z.record(z.string(), z.any()),
    select: () => z.preprocess(emptyNull, (f.free || !f.options ? z.string().max(200) : z.enum(OPTIONS[f.options].map((o) => o.value) as [string, ...string[]], { error: `${L}: ongeldige keuze` })).nullable()),
  };
  const s = (base[f.type] ?? (() => z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v ?? null), z.string().max(f.type === "textarea" ? 20000 : 500, `${L} is te lang`).nullable())))();
  return f.required ? s.refine((v) => v !== null && v !== "", `${L} is verplicht`) : s;
}
const writable = (e: Entity, c: Ctx) => e.fields.filter((f) => !f.readOnly && (!f.perm || c.can(f.perm)) && f.key !== "stage");
export function parseInput(e: Entity, c: Ctx, raw: any, partial: boolean): Record<string, any> {
  const shape: Record<string, z.ZodType> = {};
  for (const f of writable(e, c)) if (!partial || f.key in raw) shape[f.key] = fieldSchema(f);
  const src = { ...raw };
  if (!partial) for (const f of writable(e, c)) if (src[f.key] === undefined && f.default !== undefined) src[f.key] = f.default;
  else if (src[f.key] === undefined && f.type === "items") src[f.key] = []; else if (src[f.key] === undefined && f.type === "availability") src[f.key] = {};
  const out = z.object(shape).parse(src) as Record<string, any>;
  // Kolommen met een standaardwaarde in de database mogen niet NULL worden.
  for (const f of writable(e, c)) if (out[f.key] === null && f.default !== undefined) out[f.key] = f.default;
  for (const f of e.fields) if (f.type === "secret" && f.key in out) { if (out[f.key] === null || /^•+$/.test(out[f.key])) delete out[f.key]; else out[f.key] = encrypt(out[f.key]); }
  return out;
}
function where(e: Entity, c: Ctx) {
  const w: any = {}; const and: any[] = [];
  const q = c.q("q");
  if (q) for (const word of q.split(/\s+/).slice(0, 5)) and.push({ OR: e.search.map((p) => { const [a, b] = p.split("."); const cond = { contains: word, mode: "insensitive" }; return b ? { [a]: { is: { [b]: cond } } } : { [a]: cond }; }) });
  for (const [k, v] of c.url.searchParams) {
    if (!k.startsWith("f.") || v === "") continue;
    const f = e.fields.find((x) => x.key === k.slice(2)); if (!f || f.perm && !c.can(f.perm)) continue;
    w[f.key] = f.type === "bool" ? v === "true" : f.type === "tags" ? { has: v } : f.type === "number" || f.type === "money" ? Number(v) : v.includes(",") ? { in: v.split(",") } : v;
  }
  const df = e.fields.find((f) => f.type === "date" && f.required)?.key ?? "createdAt";
  if (c.q("from") || c.q("to")) and.push({ [df]: { ...(c.q("from") && { gte: new Date(c.q("from")! + "T00:00:00Z") }), ...(c.q("to") && { lte: new Date(c.q("to")! + "T23:59:59Z") }) } });
  if (and.length) w.AND = and; return w;
}
const strip = (e: Entity, c: Ctx, r: any) => { const p = plain(r); for (const f of e.fields) if (f.perm && !c.can(f.perm)) delete p[f.key]; return p; };
const titleOf = (e: Entity, r: any) => (e.name === "employees" ? `${r.firstName} ${r.lastName}` : String(r[e.title] instanceof Date ? r[e.title].toISOString().slice(0, 10) : r[e.title]));

type Hook = { before?: (d: any, c: Ctx, old: any | null) => Promise<void> | void; after?: (r: any, c: Ctx, old: any | null) => Promise<void>; beforeDelete?: (r: any, c: Ctx) => Promise<void> };
export const hooks: Record<string, Hook> = {
  customers: { after: async (r, c, old) => {
    if (!old) { await activity(db, c.user, { type: "SYSTEEM", title: "Klantdossier aangemaakt", customerId: r.id }); await emit("customer.created", { customerId: r.id }); }
    if (r.doNotContact && !old?.doNotContact) { await db.followUp.updateMany({ where: { status: { in: ["GEPLAND", "CONCEPT"] }, quote: { customerId: r.id } }, data: { status: "GESTOPT", reason: "Klant wil geen contact meer", handledAt: new Date() } }); }
  } },
  contacts: { after: async (r) => { if (r.isPrimary) await db.contact.updateMany({ where: { customerId: r.customerId, id: { not: r.id } }, data: { isPrimary: false } }); } },
  locations: { before: (d, _c, old) => { if (!old) d.qrToken = randomToken(16); if (old && ("street" in d || "city" in d || "postcode" in d) && (d.street !== old.street || d.city !== old.city)) { d.lat = null; d.lng = null; } } },
  tasks: { before: (d, _c, old) => { if (d.status === "KLAAR" && old?.status !== "KLAAR") d.completedAt = new Date(); if (d.status && d.status !== "KLAAR") d.completedAt = null; if ("dueAt" in d) d.remindedAt = null; },
    after: async (r, c, old) => { if (r.assigneeId && r.assigneeId !== old?.assigneeId && r.assigneeId !== c.user.id) await notify([r.assigneeId], { title: "Nieuwe taak voor u", body: r.title, link: "/taken" });
      if (r.customerId && r.status === "KLAAR" && old?.status !== "KLAAR") await activity(db, c.user, { type: "TAAK", title: `Taak afgerond: ${r.title}`, customerId: r.customerId, dealId: r.dealId }); } },
  employees: { before: async (d, _c, old) => { if (d.userId) { const o = await db.employee.findFirst({ where: { userId: d.userId, id: { not: old?.id ?? "" } } }); if (o) throw bad(`Dit account is al gekoppeld aan ${o.firstName} ${o.lastName}`); } } },
  leaves: { before: (d, _c, old) => { const s = d.startDate ?? old?.startDate, e = d.endDate ?? old?.endDate; if (s && e && e < s) throw bad("De einddatum ligt vóór de begindatum"); },
    after: async (r, _c, old) => { if (old && r.status !== old.status) { const e = await db.employee.findUnique({ where: { id: r.employeeId } }); await notify([e?.userId], { title: `Verlofaanvraag ${r.status.toLowerCase()}`, link: "/mijn-werk" }); } } },
  complaints: { before: (d, _c, old) => { if (d.status === "OPGELOST" && old?.status !== "OPGELOST") d.resolvedAt = new Date(); if (d.status && d.status !== "OPGELOST") d.resolvedAt = null; },
    after: async (r, c, old) => { if (!old) { await activity(db, c.user, { type: "KLACHT", title: `Klacht ${r.number}: ${r.title}`, body: r.description, customerId: r.customerId }); await emit("complaint.created", { complaintId: r.id, customerId: r.customerId }, r.id); }
      else if (r.status !== old.status) await activity(db, c.user, { type: "KLACHT", title: `Klacht ${r.number}: ${r.status === "OPGELOST" ? "opgelost" : "in behandeling"}`, body: r.solution, customerId: r.customerId }); } },
  "quality-checks": { before: (d) => { if (d.items) { const s = d.items.map((i: any) => Number(String(i.score ?? "").replace(",", "."))).filter((n: number) => n > 0); if (s.some((n: number) => n > 10)) throw bad("Cijfers liggen tussen 1 en 10"); d.score = s.length ? Math.round((s.reduce((a: number, b: number) => a + b, 0) / s.length) * 10) / 10 : null; } },
    after: async (r, c, old) => { if (!old) await activity(db, c.user, { type: "KWALITEIT", title: `Kwaliteitscontrole uitgevoerd${r.score ? `: ${Number(r.score).toLocaleString("nl-NL")}` : ""}`, body: r.note, customerId: r.customerId }); } },
  keys: { before: (d, _c, old) => { if (d.holderId && d.holderId !== old?.holderId) { d.status = "UITGEGEVEN"; d.issuedAt ??= dateOnly(); d.returnedAt = null; } if (d.status && d.status !== "UITGEGEVEN" && old?.status === "UITGEGEVEN") { d.returnedAt ??= dateOnly(); if (d.status !== "KWIJT") d.holderId = null; } },
    after: async (r, c, old) => { if (r.status !== old?.status || r.holderId !== old?.holderId) { const h = r.holderId ? await db.employee.findUnique({ where: { id: r.holderId } }) : null; await activity(db, c.user, { type: "SLEUTEL", title: `${r.label}: ${h ? `uitgegeven aan ${h.firstName} ${h.lastName}` : r.status.toLowerCase()}`, customerId: r.customerId }); } } },
};
// Taken en klachten: gekoppelde weergave ververst ook dossier en dashboard.
const topics = (n: string) => [n, "dashboard", ...(n === "customers" ? [] : ["customers"])];

for (const e of ENTITIES) {
  const m = () => (db as any)[e.model]; const base = `/${e.name}`;
  route("GET", base, `${e.perm}.read`, async (c) => {
    const w = where(e, c); const [sk, sd] = (c.q("sort") ?? "").split(":");
    const orderBy = sk && e.fields.some((f) => f.key === sk) ? [{ [sk]: sd === "desc" ? "desc" : "asc" }] : e.orderBy;
    const fmt = c.q("export");
    if (fmt) {
      const rows = (await m().findMany({ where: w, orderBy, include: e.include, take: 20000 })).map((r: any) => strip(e, c, r));
      await audit(c.user, "EXPORT", e.name, null, `${e.plural} geëxporteerd (${rows.length} regels, ${fmt})`, undefined, c.ip);
      return exportTable(fmt, e.plural, e.fields.filter((f) => f.type !== "secret" && f.type !== "items" && f.type !== "availability" && (!f.perm || c.can(f.perm)) && (fmt === "xlsx" || f.list)).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options })), rows);
    }
    const size = Math.min(Number(c.q("size") ?? 50), 500), page = Math.max(1, Number(c.q("page") ?? 1));
    const [rows, total] = await Promise.all([m().findMany({ where: w, orderBy, include: e.include, take: size, skip: (page - 1) * size }), m().count({ where: w })]);
    return { rows: rows.map((r: any) => strip(e, c, r)), total, page, size };
  }, `${e.plural} opvragen, filteren (f.veld=waarde), zoeken (q) en exporteren (export=xlsx|csv|pdf)`);
  route("GET", `${base}/:id`, `${e.perm}.read`, async (c) => { const r = await m().findUnique({ where: { id: c.params.id }, include: e.include }); if (!r) throw notFound(`${e.label} niet gevonden`); return strip(e, c, r); }, `${e.label} opvragen`);
  if (!e.noCreate) route("POST", base, `${e.perm}.write`, async (c) => {
    const raw = await c.body(z.record(z.string(), z.any())); const d = parseInput(e, c, raw, false);
    await hooks[e.name]?.before?.(d, c, null);
    const r = await db.$transaction(async (tx) => { if (e.number) d.number = await nextNumber(tx, e.number.key, e.number.prefix, e.number.pad); return (tx as any)[e.model].create({ data: d, include: e.include }); });
    await audit(c.user, "AANGEMAAKT", e.name, r.id, `${e.label} aangemaakt: ${titleOf(e, r)}`, undefined, c.ip);
    await hooks[e.name]?.after?.(r, c, null); await publish(topics(e.name)); return strip(e, c, r);
  }, `${e.label} aanmaken`);
  route("PATCH", `${base}/:id`, `${e.perm}.write`, async (c) => {
    const old = await m().findUnique({ where: { id: c.params.id } }); if (!old) throw notFound(`${e.label} niet gevonden`);
    const d = parseInput(e, c, await c.body(z.record(z.string(), z.any())), true);
    await hooks[e.name]?.before?.(d, c, old);
    const r = await m().update({ where: { id: old.id }, data: d, include: e.include }); const ch = diff(old, d);
    if (Object.keys(ch).length) await audit(c.user, "GEWIJZIGD", e.name, r.id, `${e.label} gewijzigd: ${titleOf(e, r)}`, ch, c.ip);
    await hooks[e.name]?.after?.(r, c, old); await publish(topics(e.name)); return strip(e, c, r);
  }, `${e.label} wijzigen`);
  route("DELETE", `${base}/:id`, `${e.perm}.delete`, async (c) => {
    const old = await m().findUnique({ where: { id: c.params.id } }); if (!old) throw notFound(`${e.label} niet gevonden`);
    await hooks[e.name]?.beforeDelete?.(old, c); await m().delete({ where: { id: old.id } });
    await audit(c.user, "VERWIJDERD", e.name, old.id, `${e.label} verwijderd: ${titleOf(e, old)}`, undefined, c.ip); await publish(topics(e.name)); return { ok: true };
  }, `${e.label} verwijderen`);
}
route("GET", "/keys/:id/reveal", "keys.codes", async (c) => {
  const k = await db.accessKey.findUnique({ where: { id: c.params.id } }); if (!k?.codeEnc) throw notFound("Geen code opgeslagen");
  await audit(c.user, "INGEZIEN", "keys", k.id, `Code bekeken van ${k.label}`, undefined, c.ip); return { code: decrypt(k.codeEnc) };
}, "Versleutelde code tonen (wordt gelogd)");

const LOOK: Record<string, { perm: string; run: (q: string | undefined, c: Ctx) => Promise<{ id: string; label: string; sub?: string | null }[]> }> = {
  users: { perm: "auth", run: async (q) => (await db.user.findMany({ where: { active: true, role: { not: "KLANT" }, ...(q && { name: { contains: q, mode: "insensitive" } }) }, orderBy: { name: "asc" }, take: 50 })).map((u) => ({ id: u.id, label: u.name })) },
  employees: { perm: "events.read", run: async (q) => (await db.employee.findMany({ where: { active: true, ...(q && { OR: [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }] }) }, orderBy: { firstName: "asc" }, take: 100 })).map((u) => ({ id: u.id, label: `${u.firstName} ${u.lastName}`, sub: u.function })) },
  customers: { perm: "customers.read", run: async (q) => (await db.customer.findMany({ where: { anonymizedAt: null, ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { number: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] }) }, orderBy: { name: "asc" }, take: 50 })).map((u) => ({ id: u.id, label: u.name, sub: u.city })) },
  contacts: { perm: "customers.read", run: async (q, c) => (await db.contact.findMany({ where: { ...(c.q("customerId") && { customerId: c.q("customerId") }), ...(q && { name: { contains: q, mode: "insensitive" } }) }, orderBy: { name: "asc" }, take: 50 })).map((u) => ({ id: u.id, label: u.name, sub: u.function })) },
  locations: { perm: "customers.read", run: async (q, c) => (await db.location.findMany({ where: { active: true, ...(c.q("customerId") && { customerId: c.q("customerId") }), ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { customer: { name: { contains: q, mode: "insensitive" } } }] }) }, include: { customer: { select: { name: true } } }, orderBy: { name: "asc" }, take: 50 })).map((u) => ({ id: u.id, label: u.name, sub: u.customer.name })) },
};
route("GET", "/lookup/:entity", "auth", async (c) => {
  const l = LOOK[c.params.entity]; if (!l) throw notFound(); if (c.user.role === "KLANT") c.need("customers.read"); if (l.perm !== "auth") c.need(l.perm);
  if (c.q("id")) { const m: any = { users: db.user, employees: db.employee, customers: db.customer, contacts: db.contact, locations: db.location }[c.params.entity]; const r = await m.findUnique({ where: { id: c.q("id") } }); return r ? [{ id: r.id, label: r.name ?? `${r.firstName} ${r.lastName}` }] : []; }
  return l.run(c.q("q"), c);
}, "Keuzelijsten voor relaties");
