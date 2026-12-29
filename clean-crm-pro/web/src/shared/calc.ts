import Decimal from "decimal.js";
// Rekenregels gelijk aan het officiële offertesjabloon: jaarbedrag = uren per beurt x tarief x beurten per jaar,
// maandbedrag = jaarbedrag / 12, afronding half-omhoog op centen.
type Num = number | string | Decimal | null | undefined | { toString(): string };
export const D = (x: Num) => new Decimal(x == null || x === "" ? 0 : (x as any).toString());
export const cents = (x: Decimal) => x.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const n2 = (x: Decimal) => cents(x).toNumber();

export type LineInput = { mode?: string; visitsPerYear?: Num; hoursPerVisit?: Num; rate?: Num; amountPerVisit?: Num };
export function lineYear(l: LineInput): number {
  const per = l.mode === "VAST" ? D(l.amountPerVisit) : D(l.hoursPerVisit).times(D(l.rate));
  return n2(per.times(D(l.visitsPerYear)));
}
export type QuoteInput = { lines: LineInput[]; vatRate?: Num; oneOff?: boolean; wageCostPerHour?: Num; materialPerYear?: Num; otherCostYear?: Num };
export function calcQuote(q: QuoteInput) {
  const year = q.lines.reduce((s, l) => s.plus(lineYear(l)), D(0));
  const hours = q.lines.reduce((s, l) => s.plus(l.mode === "VAST" ? D(l.hoursPerVisit).times(D(l.visitsPerYear)) : D(l.hoursPerVisit).times(D(l.visitsPerYear))), D(0));
  const vat = cents(year.times(D(q.vatRate ?? 21)).div(100));
  const hasWage = q.wageCostPerHour != null && q.wageCostPerHour !== "";
  const wage = hasWage ? hours.times(D(q.wageCostPerHour)) : null;
  const cost = wage ? wage.plus(D(q.materialPerYear)).plus(D(q.otherCostYear)) : null;
  const margin = cost ? year.minus(cost) : null;
  return {
    hoursYear: n2(hours), totalYear: n2(year), vatYear: n2(vat), totalYearIncl: n2(year.plus(vat)),
    totalMonth: q.oneOff ? n2(year) : n2(year.div(12)), total4Weeks: q.oneOff ? n2(year) : n2(year.div(13)), totalWeek: q.oneOff ? n2(year) : n2(year.div(52)),
    wageYear: wage ? n2(wage) : null, costYear: cost ? n2(cost) : null, marginYear: margin ? n2(margin) : null,
    marginPct: margin && year.gt(0) ? n2(margin.div(year).times(100)) : null,
  };
}
export type InvLine = { quantity?: Num; unitPrice?: Num; vatRate?: Num };
/** `reverse`: btw verlegd. De bedragen per tarief blijven zichtbaar, maar er wordt geen btw gerekend. */
export function calcInvoice(lines: InvLine[], reverse = false) {
  const amounts = lines.map((l) => cents(D(l.quantity).times(D(l.unitPrice))));
  const byRate = new Map<string, Decimal>();
  lines.forEach((l, i) => { const k = D(l.vatRate).toString(); byRate.set(k, (byRate.get(k) ?? D(0)).plus(amounts[i])); });
  const subtotal = amounts.reduce((s, a) => s.plus(a), D(0));
  const vats = [...byRate].map(([rate, base]) => ({ rate: Number(rate), base: n2(base), vat: reverse ? 0 : n2(base.times(rate).div(100)) }));
  const vat = vats.reduce((s, v) => s.plus(v.vat), D(0));
  return { amounts: amounts.map((a) => a.toNumber()), subtotal: n2(subtotal), vats, vat: n2(vat), total: n2(subtotal.plus(vat)) };
}
/** Wat ontbreekt nog om deze offerte te mogen versturen? Het systeem vult nooit zelf prijzen, uren of afspraken in. */
export function quoteMissing(q: any): string[] {
  const m: string[] = [];
  if (!q.lines?.length) m.push("minimaal één offerteregel");
  (q.lines ?? []).forEach((l: any, i: number) => {
    const nr = q.lines.length > 1 ? ` (regel ${i + 1})` : "";
    if (!l.description) m.push("omschrijving" + nr);
    if (l.mode !== "VAST" && !(D(l.hoursPerVisit).gt(0))) m.push("uren per beurt" + nr);
    if (l.mode !== "VAST" && !(D(l.rate).gt(0))) m.push("uurtarief" + nr);
    if (l.mode === "VAST" && !(D(l.amountPerVisit).gt(0))) m.push("vast bedrag per beurt" + nr);
    if (!(D(l.visitsPerYear).gt(0))) m.push("aantal beurten per jaar" + nr);
  });
  if (!q.salutation) m.push("aanhef");
  if (!q.text1) m.push("toelichting op de werkzaamheden");
  const c = q.customer;
  if (c) for (const [k, l] of [["name", "klantnaam"], ["street", "adres"], ["postcode", "postcode"], ["city", "plaats"]] as const) if (!c[k]) m.push(l + " van de klant");
  return m;
}
export const euro = (x: Num, digits = 2) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(D(x).toNumber());
export const geld = (x: Num) => new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents(D(x)).toNumber());
export const getal = (x: Num) => new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 2, useGrouping: false }).format(cents(D(x)).toNumber());
/** ISO-weeknummer en bijbehorend jaar. */
export function isoWeek(d: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = t.getUTCFullYear();
  return { year: y, week: Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7) };
}
