#!/usr/bin/env node
/**
 * contrast.mjs — WCAG 2.x-contrastcontrole voor een kleurenpalet.
 * Gebruik: node contrast.mjs "#0e0f14" "#f4f1ea" "#ff7a45" [--pairs fg:bg,fg:bg] [--json]
 * Zonder --pairs worden alle combinaties getest. Exitcode 1 als een expliciet paar (--pairs) AA niet haalt.
 */
const args = process.argv.slice(2);
const json = args.includes('--json');
const pi = args.indexOf('--pairs');
const pairsArg = pi > -1 ? args[pi + 1] : null;
const colors = args.filter((a, i) => /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(a) && i !== pi + 1);

function hex(c) {
  let h = c.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`ongeldige kleur: ${c}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = (c) => { const [r, g, b] = hex(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function ratio(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
const grade = (r) => ({ AA: r >= 4.5, AA_large: r >= 3, AAA: r >= 7 });

let pairs = [];
if (pairsArg) pairs = pairsArg.split(',').map((p) => p.split(':'));
else for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) pairs.push([colors[i], colors[j]]);
if (!pairs.length) { console.error('Gebruik: node contrast.mjs "#000" "#fff" [...] of --pairs "#fg:#bg,..."'); process.exit(2); }

const rows = pairs.map(([f, b]) => { const r = ratio(f, b); return { fg: f, bg: b, ratio: +r.toFixed(2), ...grade(r) }; });
if (json) console.log(JSON.stringify(rows, null, 2));
else for (const r of rows) {
  const verdict = r.AAA ? 'AAA' : r.AA ? 'AA' : r.AA_large ? 'alleen grote tekst/UI (AA large)' : 'FAIL';
  console.log(`${r.fg} op ${r.bg}: ${r.ratio}:1  → ${verdict}`);
}
process.exit(pairsArg && rows.some((r) => !r.AA) ? 1 : 0);
