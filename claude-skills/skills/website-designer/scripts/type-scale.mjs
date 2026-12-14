#!/usr/bin/env node
/**
 * type-scale.mjs — vloeiende typografische schaal als CSS custom properties met clamp().
 * Gebruik: node type-scale.mjs --base 18 --ratio 1.25 [--min-vw 360 --max-vw 1280 --steps 6]
 */
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? +process.argv[i + 1] : d; };
const base = arg('--base', 18), ratio = arg('--ratio', 1.25), minVw = arg('--min-vw', 360), maxVw = arg('--max-vw', 1280), steps = arg('--steps', 6);
if (!(base > 8 && ratio > 1 && ratio < 2)) { console.error('base > 8 en 1 < ratio < 2'); process.exit(2); }
const names = ['sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl'];
const lines = [':root {'];
for (let s = -1; s < steps; s++) {
  const max = base * ratio ** s;
  const min = Math.max(12, max * (s > 1 ? 0.72 : 0.92)); // grote koppen krimpen meer op mobiel
  const slope = (max - min) / (maxVw - minVw);
  const inter = min - slope * minVw;
  lines.push(`  --step-${names[s + 1]}: clamp(${(min / 16).toFixed(3)}rem, ${(inter / 16).toFixed(3)}rem + ${(slope * 100).toFixed(3)}vw, ${(max / 16).toFixed(3)}rem);`);
}
lines.push('}');
console.log(lines.join('\n'));
