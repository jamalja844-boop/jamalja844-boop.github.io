import { db } from "./db";
import { bad, HttpError } from "./http";
import { sha256 } from "./crypto";
import { redis, withLock } from "./redis";
import { getSetting } from "./settings";
import { usd } from "@/shared/video";

// Eén kostenboek en één maandlimiet voor alle AI-diensten: foto's, videofragmenten, presentatoren en stemmen.
const month = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); }, r2 = (n: number) => Math.round(n * 100) / 100;
export const upCent = (n: number) => Math.ceil(n * 100 - 1e-6) / 100;
/** Uitgaven aan AI-diensten in deze maand, in dollars. Een bestelling telt mee vanaf het moment van goedkeuren. */
export async function spentAI() { const r = await db.aiCost.findMany({ where: { createdAt: { gte: month() }, void: false }, select: { estimate: true, cost: true } }); return r.reduce((a, t) => a + Number(t.cost ?? t.estimate), 0); }
export async function quote(amount: number) { const cap = (await getSetting("video")).monthlyCap, used = await spentAI(), cost = upCent(amount); return { cost, used: r2(used), cap, left: Math.max(0, r2(cap - used)), ok: used + cost <= cap + 1e-9 }; }
/** Wacht kort op zijn beurt: het slot is na een paar tellen al weer vrij. */
async function turn<T>(fn: () => Promise<T>) { for (let i = 0; i < 40; i++) { const r = await withLock("video-kosten", 20, fn); if (r) return r; await new Promise((z) => setTimeout(z, 60 + Math.random() * 90)); } return null; }
const dup = (same: unknown) => `dubbel:kosten:${sha256(JSON.stringify(same))}`;
/** Deze bestelling is klaar of mislukt: hij mag weer opnieuw worden geplaatst. */
export const orderDone = (same: unknown) => redis().del(dup(same));
/** Bestelt pas na akkoord op precies dit bedrag, en nooit boven het maandplafond. Alles loopt achter één slot, zodat twee bestellingen tegelijk er samen niet overheen gaan. `same` beschrijft de bestelling: precies dezelfde binnen `hold` seconden is dubbel tikken en wordt niet nog eens betaald. */
export async function approved<T>(o: { amount: number; given: number; akkoord: boolean; same?: unknown; hold?: number }, make: (cost: number) => Promise<T>): Promise<T> {
  if (!o.akkoord) throw bad("Geef eerst akkoord voor de kosten"); const k = o.same ? dup(o.same) : "", r = await turn(async () => {
    const q = await quote(o.amount); if (Math.abs(q.cost - o.given) > 0.004) throw new HttpError(409, `De prijs is nu ${usd(q.cost)}. Bekijk het bedrag en geef opnieuw akkoord.`, { cost: q.cost }); if (!q.ok) throw new HttpError(409, `Dit gaat over het maandplafond van ${usd(q.cap)} heen. Er is deze maand al ${usd(q.used)} besteld. De beheerder kan het plafond verhogen bij Instellingen, Videostudio.`); if (k && (await redis().set(k, "1", "EX", o.hold ?? 8, "NX")) !== "OK") throw new HttpError(409, "Deze bestelling is zojuist al geplaatst. Er zijn geen extra kosten gemaakt."); try { return { v: await make(q.cost) }; } catch (e) { if (k) await redis().del(k); throw e; }
  }); if (!r) throw bad("Er wordt net een andere bestelling verwerkt. Probeer het zo opnieuw."); return r.v;
}
export const book = (id: string, d: { provider: string; kind: string; label: string; estimate: number; units?: number; by?: string }) => db.aiCost.create({ data: { id, ...d } });
/** Echte kosten vastleggen zodra de dienst die noemt. */
export const settleCost = (id: string, cost: number) => db.aiCost.updateMany({ where: { id }, data: { cost } });
/** De dienst heeft de opdracht niet aangenomen: dan kost het niets. */
export const voidCost = (id: string) => db.aiCost.updateMany({ where: { id, cost: null }, data: { void: true } });
