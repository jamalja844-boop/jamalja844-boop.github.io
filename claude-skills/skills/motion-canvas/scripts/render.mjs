#!/usr/bin/env node
/**
 * render.mjs — Motion Canvas-project headless renderen naar MP4.
 *
 * Start de Vite-dev-server van het project, opent de Motion Canvas-editor in headless Chromium
 * (Playwright), klikt op "Render" (exporter: Video (FFmpeg), ingesteld in src/project.meta) en
 * wacht tot output/project.mp4 klaar is. Daarna wordt de server netjes gestopt.
 *
 * Gebruik: node render.mjs --project <map> [--out output/project.mp4] [--port 9123] [--timeout 900]
 * Vereist: npm install in het project, Playwright (npm i -D playwright && npx playwright install chromium).
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';

const require = createRequire(import.meta.url);

// Zoekt een pakket in: deze map omhoog, het huidige project, en de gedeelde studio-tools (~/.claude/studio).
import os from 'node:os';
const __roots = [import.meta.url, path.join(process.cwd(), 'noop.js'), path.join(os.homedir(), '.claude', 'studio', 'noop.js')];
function requireAny(names) {
  for (const root of __roots) {
    const req = createRequire(root);
    for (const n of names) { try { return req(n); } catch {} }
  }
  return null;
}
function resolveAny(spec) {
  for (const root of __roots) { try { return createRequire(root).resolve(spec); } catch {} }
  return null;
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const fail = (m, c = 1) => { console.error(`FOUT: ${m}`); process.exit(c); };

const project = path.resolve(arg('--project', '.'));
const timeoutS = +arg('--timeout', 900);
if (!fs.existsSync(path.join(project, 'node_modules'))) fail(`voer eerst npm install uit in ${project}`);
if (!fs.existsSync(path.join(project, 'src', 'project.ts'))) fail('src/project.ts niet gevonden: is dit een Motion Canvas-project?');

const { chromium } = requireAny(['playwright', 'playwright-core', '@playwright/test']) || {};
if (!chromium) fail('Playwright niet gevonden: npm i -D playwright && npx playwright install chromium');

const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const port = +arg('--port', 0) || await freePort();
const outDir = path.join(project, 'output');
const before = new Set(fs.existsSync(outDir) ? fs.readdirSync(outDir) : []);
const started = Date.now();

const viteBin = path.join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
const vite = spawn(viteBin, ['--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: project, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
let viteLog = '';
vite.stdout.on('data', (d) => { viteLog += d; });
vite.stderr.on('data', (d) => { viteLog += d; });
const stop = () => { try { vite.kill('SIGTERM'); } catch {} };
process.on('exit', stop);

// wachten tot de server antwoordt
const url = `http://127.0.0.1:${port}/`;
for (let i = 0; ; i++) {
  try { const r = await fetch(url); if (r.ok) break; } catch {}
  if (i > 120) { stop(); fail(`Vite start niet:\n${viteLog.slice(-800)}`); }
  await new Promise((r) => setTimeout(r, 250));
}

const launch = {};
if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url, { waitUntil: 'load' });
const renderBtn = page.locator('button', { hasText: /^Render$/ });
await renderBtn.waitFor({ timeout: 60000 });
await page.waitForTimeout(1500); // scène laten initialiseren
await renderBtn.click();
console.log('Renderen gestart...');

// klaar zodra de knop weer "Render" toont en er een nieuw videobestand is met stabiele grootte
let result = null;
let lastSize = -1;
let stable = 0;
await page.waitForTimeout(2000);
while (Date.now() - started < timeoutS * 1000) {
  await page.waitForTimeout(1000);
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => /\.(mp4|webm|mov)$/i.test(f)) : [];
  const fresh = files.map((f) => path.join(outDir, f)).filter((f) => fs.statSync(f).mtimeMs >= started - 1000);
  const idle = (await renderBtn.count()) > 0 && (await renderBtn.isEnabled());
  if (fresh.length && idle) {
    const size = fs.statSync(fresh[0]).size;
    stable = size === lastSize && size > 0 ? stable + 1 : 0;
    lastSize = size;
    if (stable >= 2) { result = fresh[0]; break; }
  }
}
await browser.close();
stop();
if (!result) fail(`render niet afgerond binnen ${timeoutS}s${errors.length ? '\nPaginafouten: ' + errors.slice(0, 3).join(' | ') : ''}`, 2);
const target = arg('--out');
if (target) {
  const dest = path.resolve(project, target);
  if (path.resolve(result) !== dest) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(result, dest); result = dest; }
}
console.log(`OK ${result} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
process.exit(0);
