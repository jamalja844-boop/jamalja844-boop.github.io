#!/usr/bin/env node
/**
 * check-licenses.mjs — controleert de licenties van alle geïnstalleerde npm-pakketten van een project.
 * Gebruik: node check-licenses.mjs <projectmap> [--prod] [--json rapport.json] [--allow "MIT,ISC,..."]
 *   --prod   alleen dependencies (wat in de website/app terechtkomt), zonder devDependencies
 * Indeling:  toegestaan  = permissief (MIT, ISC, BSD, Apache-2.0, 0BSD, Unlicense, CC0, BlueOak, Python-2.0, MPL-2.0*)
 *            controleren = copyleft (LGPL, MPL), onbekend of eigen/commercieel ("SEE LICENSE IN", UNLICENSED)
 *            geweigerd   = sterk copyleft (GPL, AGPL, SSPL, CC-BY-NC)
 * Exitcode 0 = alles toegestaan, 1 = iets geweigerd of te controleren, 2 = gebruiksfout. Werkt offline.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : undefined; };
const dir = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--json', '--allow'].includes(args[i - 1])) || '.');
const pkgFile = path.join(dir, 'package.json');
if (!fs.existsSync(pkgFile)) { console.error(`FOUT: ${pkgFile} niet gevonden`); process.exit(2); }
if (!fs.existsSync(path.join(dir, 'node_modules'))) { console.error('FOUT: node_modules ontbreekt (eerst npm install)'); process.exit(2); }

const ALLOW = new Set((opt('--allow') || 'MIT,ISC,BSD-2-Clause,BSD-3-Clause,Apache-2.0,0BSD,Unlicense,CC0-1.0,BlueOak-1.0.0,Python-2.0,CC-BY-4.0,MIT-0,Zlib').split(','));
const DENY = /\b(A?GPL|SSPL|CC-BY-NC|BUSL|Commons-Clause)/i;
const REVIEW = /\b(LGPL|MPL|EPL|CDDL|SEE LICENSE|UNLICENSED|Remotion)/i;

const root = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const lock = fs.existsSync(path.join(dir, 'package-lock.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8')) : null;
const prod = args.includes('--prod');

// alle pakketten uit package-lock (v3) of door node_modules te lopen
const entries = [];
if (lock?.packages) {
  for (const [p, meta] of Object.entries(lock.packages)) {
    if (!p.startsWith('node_modules/') || (prod && meta.dev)) continue;
    const name = p.split('node_modules/').pop();
    let lic = meta.license;
    const pj = path.join(dir, p, 'package.json');
    if (!lic && fs.existsSync(pj)) { const j = JSON.parse(fs.readFileSync(pj, 'utf8')); lic = j.license || j.licenses?.map((l) => l.type || l).join(' OR '); }
    entries.push({ name, version: meta.version, license: typeof lic === 'object' ? lic.type : lic || 'ONBEKEND', direct: name in (root.dependencies || {}) || (!prod && name in (root.devDependencies || {})) });
  }
} else {
  const walk = (nm) => fs.existsSync(nm) && fs.readdirSync(nm).forEach((n) => {
    if (n.startsWith('.')) return;
    if (n.startsWith('@')) return walk(path.join(nm, n)).length;
    const pj = path.join(nm, n, 'package.json');
    if (!fs.existsSync(pj)) return;
    const j = JSON.parse(fs.readFileSync(pj, 'utf8'));
    entries.push({ name: j.name, version: j.version, license: j.license || 'ONBEKEND', direct: j.name in { ...root.dependencies, ...root.devDependencies } });
  }) || [];
  walk(path.join(dir, 'node_modules'));
}

function classify(lic) {
  const parts = String(lic).replace(/[()]/g, '').split(/\s+OR\s+/i);
  if (parts.some((p) => ALLOW.has(p.trim()))) return 'toegestaan'; // bij "A OR B" mag je de permissieve kiezen
  if (DENY.test(lic)) return 'geweigerd';
  if (REVIEW.test(lic) || lic === 'ONBEKEND') return 'controleren';
  return String(lic).split(/\s+AND\s+/i).every((p) => ALLOW.has(p.replace(/[()]/g, '').trim())) ? 'toegestaan' : 'controleren';
}
for (const e of entries) e.status = classify(e.license);

const by = (s) => entries.filter((e) => e.status === s);
const counts = {};
entries.forEach((e) => { counts[e.license] = (counts[e.license] || 0) + 1; });
console.log(`Licenties in ${path.basename(dir)} (${entries.length} pakketten${prod ? ', alleen productie' : ''}):`);
console.log('  ' + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ×${n}`).join(', '));
console.log('Directe afhankelijkheden:');
entries.filter((e) => e.direct).sort((a, b) => a.name.localeCompare(b.name)).forEach((e) => console.log(`  ${e.status === 'toegestaan' ? '✔' : e.status === 'geweigerd' ? '✘' : '!'} ${e.name}@${e.version}  ${e.license}`));
for (const e of by('controleren')) console.log(`  ! controleren: ${e.name}@${e.version} (${e.license})`);
for (const e of by('geweigerd')) console.log(`  ✘ geweigerd:   ${e.name}@${e.version} (${e.license})`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ project: dir, prod, entries }, null, 2));
const bad = by('geweigerd').length + by('controleren').length;
console.log(bad ? `${by('geweigerd').length} geweigerd, ${by('controleren').length} te controleren — beoordeel met de gebruiker` : 'Alle licenties toegestaan.');
process.exit(bad ? 1 : 0);
