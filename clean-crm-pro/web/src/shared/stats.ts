/** Statistiek voor A/B-tests: twee percentages vergelijken. */
export const cdf = (z: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804 * Math.exp((-z * z) / 2); const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; };
export type Rate = { n: number; x: number };
/** @returns het verschil van a ten opzichte van b en de tweezijdige kans dat dit toeval is. */
export function compare(a: Rate, b: Rate) { if (!a.n || !b.n) return { lift: null as number | null, p: 1 }; const pa = a.x / a.n, pb = b.x / b.n, pool = (a.x + b.x) / (a.n + b.n), se = Math.sqrt(pool * (1 - pool) * (1 / a.n + 1 / b.n)); const z = se ? (pa - pb) / se : 0; return { lift: pb ? pa / pb - 1 : null, p: 2 * (1 - cdf(Math.abs(z))) }; }
export const add = (l: Rate[]): Rate => l.reduce((s, x) => ({ n: s.n + x.n, x: s.x + x.x }), { n: 0, x: 0 });
