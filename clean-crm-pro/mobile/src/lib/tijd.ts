/** Datums en getallen in de taal van de gebruiker, altijd met gewone cijfers en in de tijd van Nederland. */
let taal = "nl"; const TAG: Record<string, string> = { nl: "nl-NL", en: "en-GB", ar: "ar-EG-u-nu-latn", fr: "fr-FR", de: "de-DE", es: "es-ES", tr: "tr-TR", pl: "pl-PL" }; const ZONE = "Europe/Amsterdam"; const pot = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();
export const zetTijdTaal = (l: string) => { taal = l; };
const df = (o: Intl.DateTimeFormatOptions) => { const k = taal + JSON.stringify(o); let f = pot.get(k); if (!f) pot.set(k, (f = new Intl.DateTimeFormat(TAG[taal], { timeZone: ZONE, ...o }))); return f as Intl.DateTimeFormat; };
type D = string | number | Date; const d = (x: D) => (x instanceof Date ? x : new Date(typeof x === "string" && x.length === 10 ? `${x}T12:00:00Z` : x));
export const uur = (x: D) => df({ hour: "2-digit", minute: "2-digit", hour12: false }).format(d(x));
export const dag = (x: D) => df({ day: "numeric", month: "short", year: "numeric" }).format(d(x));
export const dagKort = (x: D) => df({ weekday: "short", day: "numeric", month: "short" }).format(d(x));
export const dagLang = (x: D) => { const s = df({ weekday: "long", day: "numeric", month: "long" }).format(d(x)); return s.charAt(0).toLocaleUpperCase(TAG[taal]) + s.slice(1); };
export const getal = (n: number, dec = 2) => { const k = `n${taal}${dec}`; let f = pot.get(k); if (!f) pot.set(k, (f = new Intl.NumberFormat(TAG[taal], { maximumFractionDigits: dec }))); return (f as Intl.NumberFormat).format(n); };
export const euro = (n: number, dec = 2) => { const k = `e${taal}${dec}`; let f = pot.get(k); if (!f) pot.set(k, (f = new Intl.NumberFormat(TAG[taal], { style: "currency", currency: "EUR", minimumFractionDigits: dec, maximumFractionDigits: dec }))); return (f as Intl.NumberFormat).format(n); };
const ymdF = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** JJJJ-MM-DD in Nederland. */
export const ymd = (x: D = new Date()) => { const p = Object.fromEntries(ymdF.formatToParts(d(x)).map((q) => [q.type, q.value])); return `${p.year}-${p.month}-${p.day}`; };
export const plus = (s: string, n: number) => new Date(Date.parse(`${s}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const maandag = (s: string) => plus(s, -((new Date(`${s}T12:00:00Z`).getUTCDay() + 6) % 7));
export const isoWeek = (s: string) => { const t = new Date(`${plus(maandag(s), 3)}T12:00:00Z`), y = t.getUTCFullYear(); return { year: y, week: 1 + Math.floor((+t - Date.UTC(y, 0, 1, 12)) / 6048e5) }; };
export const duur = (min: number) => `${Math.floor(min / 60)}:${String(Math.max(0, min) % 60).padStart(2, "0")}`;
