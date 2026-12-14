#!/usr/bin/env node
/**
 * check-motion.mjs — controle van scroll-animaties en interactieve 3D (lokaal, niets wordt gepubliceerd).
 *
 * Per viewport (desktop 1440x900 en mobiel 390x844):
 *   - scrolt de pagina stap voor stap tot onderaan en weer terug
 *   - meet lange taken (Long Tasks API, > 50 ms), layout shifts (CLS), JS-fouten en mislukte requests
 *   - controleert horizontale overflow op mobiel
 *   - controleert dat canvas-elementen (WebGL) daadwerkelijk getekend zijn (niet leeg)
 * Daarna met prefers-reduced-motion: reduce:
 *   - alle tekst in <main> moet zichtbaar zijn (opacity > 0.1)
 *
 * Gebruik: node check-motion.mjs --dir .   |   --url http://localhost:5173/   [--json rapport.json] [--screenshots map/]
 * Exitcode 0 = geslaagd, 1 = FAIL, 2 = gebruiksfout.
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const roots = [import.meta.url, path.join(process.cwd(), 'noop.js'), path.join(os.homedir(), '.claude', 'studio', 'noop.js')];
function requireAny(names) {
  for (const r of roots) { const q = createRequire(r); for (const n of names) { try { return q(n); } catch {} } }
  return null;
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const fail = (m) => { console.error(`FOUT: ${m}`); process.exit(2); };
const { chromium } = requireAny(['playwright', 'playwright-core', '@playwright/test']) || {};
if (!chromium) fail('Playwright niet gevonden: npm i -D playwright (of voer install.sh uit)');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.json': 'application/json', '.woff2': 'font/woff2' };
function serve(dir) {
  const root = path.resolve(dir);
  const srv = http.createServer((req, res) => {
    let f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

const results = [];
const add = (check, status, detail, vp = '') => results.push({ check, status, detail, viewport: vp });

const INIT = `(() => {
  window.__lt = []; window.__cls = 0;
  try { new PerformanceObserver(l => l.getEntries().forEach(e => __lt.push(e.duration))).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) __cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch {}
})();`;

async function open(browser, url, size, reduce = false) {
  const ctx = await browser.newContext({ viewport: size, reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [], bad = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  await page.addInitScript(INIT);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  return { ctx, page, errors, bad };
}

async function main() {
  let server, url = arg('--url');
  const dir = arg('--dir');
  if (!url && !dir) fail('geef --dir <map> of --url <adres>');
  if (dir) {
    if (!fs.existsSync(path.join(dir, 'index.html'))) fail(`${dir}/index.html niet gevonden`);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    if (/node_modules\//.test(html) && !fs.existsSync(path.join(dir, 'node_modules'))) fail('node_modules ontbreekt: voer eerst npm install uit');
    server = await serve(dir);
    url = `http://127.0.0.1:${server.address().port}/`;
  }
  const shots = arg('--screenshots');
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    for (const vp of [{ name: 'desktop', size: { width: 1440, height: 900 } }, { name: 'mobiel', size: { width: 390, height: 844 } }]) {
      const { ctx, page, errors, bad } = await open(browser, url, vp.size);
      const loadCls = await page.evaluate(() => window.__cls);
      const gl = await page.evaluate(() => { try { const c = document.createElement('canvas').getContext('webgl'); const d = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : c.RENDERER); } catch { return ''; } });
      const software = /swiftshader|llvmpipe|software/i.test(gl);
      const H = await page.evaluate(() => document.documentElement.scrollHeight);
      const step = Math.round(vp.size.height * 0.5);
      for (let y = 0; y <= H; y += step) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(90); }
      await page.waitForTimeout(500);
      if (shots) await page.screenshot({ path: path.join(shots, `${vp.name}-bottom.png`) });
      for (let y = H; y >= 0; y -= step * 2) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(60); }
      await page.waitForTimeout(400);
      if (shots) await page.screenshot({ path: path.join(shots, `${vp.name}-top.png`) });
      const m = await page.evaluate(() => ({ lt: window.__lt, cls: window.__cls, ow: document.documentElement.scrollWidth - innerWidth }));
      const long = m.lt.filter((d) => d > 50), worst = Math.max(0, ...m.lt);
      // Software-rendering (geen GPU) maakt WebGL-init traag: > 400 ms is FAIL, veel taken > 50 ms een waarschuwing.
      const lt = worst > 400 ? (software ? 'WARN' : 'FAIL') : long.length > 5 || worst > 200 ? 'WARN' : 'PASS';
      add('lange taken', lt, `${long.length} taken > 50 ms (langste ${Math.round(worst)} ms)` +
        (software && lt !== 'PASS' ? ' — software-WebGL (geen GPU); herhaal op een machine met GPU' : ''), vp.name);
      // CLS bij het laden telt zwaar; verschuivingen tijdens scrollen (bijv. ScrollTrigger-pins) zijn een waarschuwing.
      add('CLS (laden)', loadCls > 0.25 ? 'FAIL' : loadCls > 0.1 ? 'WARN' : 'PASS', loadCls.toFixed(3), vp.name);
      const scrollCls = m.cls - loadCls;
      add('layout shift tijdens scrollen', scrollCls > 0.1 ? 'WARN' : 'PASS', scrollCls.toFixed(3) +
        (scrollCls > 0.1 ? ' — vaak door pinning; overweeg pinType:"transform" of vaste hoogtes' : ''), vp.name);
      add('JS-fouten', errors.length ? 'FAIL' : 'PASS', errors.slice(0, 3).join(' | ') || 'geen', vp.name);
      add('requests', bad.length ? 'FAIL' : 'PASS', bad.slice(0, 3).join(' | ') || 'geen 4xx/5xx', vp.name);
      if (vp.name === 'mobiel') add('horizontale overflow', m.ow > 2 ? 'FAIL' : 'PASS', `${m.ow}px`, vp.name);
      const canvases = await page.$$('canvas');
      for (const [i, c] of canvases.entries()) {
        await c.scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        const buf = await c.screenshot();
        const uniq = new Set();
        for (let k = 0; k < buf.length; k += 97) uniq.add(buf[k]);
        add(`canvas ${i + 1} getekend`, uniq.size > 12 ? 'PASS' : 'FAIL', `${uniq.size} unieke bytewaarden in steekproef`, vp.name);
      }
      await ctx.close();
    }
    // Reduced motion: inhoud moet zichtbaar zijn zonder animatie
    const { ctx, page, errors } = await open(browser, url, { width: 1280, height: 800 }, true);
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y <= H; y += 400) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(60); }
    await page.waitForTimeout(600);
    const hidden = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('main h1, main h2, main h3, main p, main li, main blockquote, main strong, main button, main a')) {
        if (!el.textContent.trim()) continue;
        let n = el, op = 1;
        while (n && n !== document.body) {
          const cs = getComputedStyle(n);
          if (cs.visibility === 'hidden' || cs.display === 'none') { op = 0; break; }
          op *= +cs.opacity; n = n.parentElement;
        }
        if (op < 0.1 && !el.closest('.sr, .sr-only')) out.push(el.textContent.trim().slice(0, 40));
      }
      return out;
    });
    add('reduced motion: inhoud zichtbaar', hidden.length ? 'FAIL' : 'PASS',
      hidden.length ? `onzichtbaar: ${hidden.slice(0, 4).join(' | ')}` : 'alle tekst zichtbaar', 'reduce');
    add('reduced motion: JS-fouten', errors.length ? 'FAIL' : 'PASS', errors.slice(0, 2).join(' | ') || 'geen', 'reduce');
    await ctx.close();
  } finally {
    await browser.close();
    server?.close();
  }
  const icon = { PASS: '✔', WARN: '!', FAIL: '✘' };
  for (const r of results) console.log(`${icon[r.status]} [${r.status}] ${r.viewport.padEnd(8)} ${r.check}: ${r.detail}`);
  const nf = results.filter((r) => r.status === 'FAIL').length, nw = results.filter((r) => r.status === 'WARN').length;
  console.log(`\nResultaat: ${results.length - nf - nw} PASS, ${nw} WARN, ${nf} FAIL`);
  const j = arg('--json');
  if (j) fs.writeFileSync(j, JSON.stringify({ url, results }, null, 2));
  process.exit(nf ? 1 : 0);
}
main().catch((e) => fail(e.stack || e.message));
