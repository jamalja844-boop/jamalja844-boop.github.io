#!/usr/bin/env node
/**
 * audit.mjs — kwaliteitscontrole voor een gebouwde website (lokaal, er wordt niets gepubliceerd).
 *
 * Controleert per viewport (mobiel 390px + desktop 1440px):
 *   SEO:            <title> (10-60), meta description (50-160), lang, canonical, Open Graph, één <h1>,
 *                   kopvolgorde, robots.txt/sitemap.xml, JSON-LD
 *   Toegankelijkheid: axe-core (WCAG 2.1 A/AA), alt-teksten, labels, skip-link
 *   Prestaties:     LCP, CLS, totale overdracht (KB), aantal requests, render-blocking scripts
 *   Robuustheid:    JavaScript-fouten, 404's, horizontale scroll op mobiel, gebroken interne ankers
 *   Veiligheid:     CSP aanwezig, geen inline geheimen (API-sleutelpatronen) in de HTML/JS
 *
 * Gebruik:
 *   node audit.mjs --dir dist               # serveert de map zelf op 127.0.0.1
 *   node audit.mjs --url http://localhost:5173/
 *   opties: --json rapport.json --screenshots map/ --strict (WARN telt als fout)
 * Exitcode 0 = geslaagd, 1 = FAIL gevonden.
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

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
const has = (k) => process.argv.includes(k);
const fail = (m) => { console.error(`FOUT: ${m}`); process.exit(2); };

const { chromium } = requireAny(['playwright', 'playwright-core', '@playwright/test']) || {};
if (!chromium) fail('Playwright niet gevonden: npm i -D playwright && npx playwright install chromium');

function findAxe() {
  return resolveAny('axe-core/axe.min.js');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon', '.mp4': 'video/mp4' };

function serve(dir) {
  const root = path.resolve(dir);
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.resolve(root, '.' + u);
    if (!f.startsWith(root)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return res.writeHead(404).end('404');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

const results = [];
const add = (check, status, detail, viewport = '') => results.push({ check, status, detail, viewport });

const SECRET_PATTERNS = [/sk-[A-Za-z0-9]{20,}/, /AKIA[0-9A-Z]{16}/, /AIza[0-9A-Za-z_-]{35}/, /ghp_[A-Za-z0-9]{36}/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/, /sk_live_[0-9a-zA-Z]{20,}/];

async function main() {
  let server, url = arg('--url');
  const dir = arg('--dir');
  if (!url && !dir) fail('geef --dir <buildmap> of --url <adres>');
  if (dir) {
    if (!fs.existsSync(path.join(dir, 'index.html'))) fail(`${dir}/index.html niet gevonden (eerst bouwen: npm run build)`);
    server = await serve(dir);
    url = `http://127.0.0.1:${server.address().port}/`;
    add('robots.txt', fs.existsSync(path.join(dir, 'robots.txt')) ? 'PASS' : 'WARN', 'aanwezig in build');
    add('sitemap.xml', fs.existsSync(path.join(dir, 'sitemap.xml')) ? 'PASS' : 'WARN', 'aanwezig in build');
    // geheimen-scan in alle tekstbestanden van de build
    const hits = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) return walk(p);
      if (/\.(html|js|css|json|txt|map)$/.test(e.name)) {
        const txt = fs.readFileSync(p, 'utf8');
        SECRET_PATTERNS.forEach((re) => { if (re.test(txt)) hits.push(`${path.relative(dir, p)} (${re.source.slice(0, 12)}…)`); });
      }
    });
    walk(dir);
    add('geen geheimen in build', hits.length ? 'FAIL' : 'PASS', hits.length ? hits.join(', ') : 'geen API-sleutelpatronen gevonden');
  }

  const axePath = findAxe();
  const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
  const browser = await chromium.launch(launch);
  const shots = arg('--screenshots');
  if (shots) fs.mkdirSync(shots, { recursive: true });

  for (const vp of [{ name: 'mobiel', width: 390, height: 844, mobile: true }, { name: 'desktop', width: 1440, height: 900 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.mobile, hasTouch: !!vp.mobile, bypassCSP: true }); // alleen zodat axe-core geïnjecteerd kan worden
    const page = await ctx.newPage();
    const errors = [], notFound = [];
    let bytes = 0, requests = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', async (r) => {
      requests++;
      if (r.status() >= 400) notFound.push(`${r.status()} ${r.url()}`);
      try { const h = await r.headerValue('content-length'); bytes += h ? +h : (await r.body()).length; } catch {}
    });
    await page.addInitScript(() => {
      window.__lcp = 0; window.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    if (!resp || !resp.ok()) { add('pagina laadt', 'FAIL', `status ${resp && resp.status()}`, vp.name); continue; }
    // langzaam scrollen zodat scroll-animaties en lazy content triggeren
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(800);

    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => +h.tagName[1]);
      let skips = 0; for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i - 1] > 1) skips++;
      const ids = new Set([...document.querySelectorAll('[id]')].map((e) => e.id));
      const anchors = [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href').slice(1)).filter((h) => h && !ids.has(h));
      return {
        title: document.title, desc: q('meta[name="description"]')?.content || '', lang: document.documentElement.lang,
        canonical: q('link[rel="canonical"]')?.href || '', og: !!q('meta[property="og:title"]') && !!q('meta[property="og:image"]'),
        h1: document.querySelectorAll('h1').length, skips, jsonld: !!q('script[type="application/ld+json"]'),
        csp: !!q('meta[http-equiv="Content-Security-Policy"]'), viewport: !!q('meta[name="viewport"]'),
        imgsNoAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
        imgsNoSize: [...document.images].filter((i) => !(i.getAttribute('width') && i.getAttribute('height')) && !i.style.aspectRatio).length,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, brokenAnchors: anchors,
        skip: !!q('a[href="#main"], a.skip-link'), lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(3),
        blocking: [...document.querySelectorAll('head script[src]:not([async]):not([defer]):not([type="module"])')].length,
      };
    });
    if (vp.name === 'desktop') {
      add('title', info.title.length >= 10 && info.title.length <= 60 ? 'PASS' : 'WARN', `${info.title.length} tekens: "${info.title}"`);
      add('meta description', info.desc.length >= 50 && info.desc.length <= 160 ? 'PASS' : 'WARN', `${info.desc.length} tekens`);
      add('lang-attribuut', info.lang ? 'PASS' : 'FAIL', info.lang || 'ontbreekt');
      add('canonical', info.canonical ? 'PASS' : 'WARN', info.canonical || 'ontbreekt');
      add('Open Graph', info.og ? 'PASS' : 'WARN', info.og ? 'og:title + og:image' : 'onvolledig');
      add('één h1', info.h1 === 1 ? 'PASS' : 'FAIL', `${info.h1} h1-elementen`);
      add('kopvolgorde', info.skips ? 'WARN' : 'PASS', info.skips ? `${info.skips} overgeslagen niveau(s)` : 'logisch');
      add('structured data', info.jsonld ? 'PASS' : 'WARN', info.jsonld ? 'JSON-LD aanwezig' : 'geen JSON-LD');
      add('Content-Security-Policy', info.csp ? 'PASS' : 'WARN', info.csp ? 'meta-CSP aanwezig (beter: als HTTP-header)' : 'ontbreekt');
      add('skip-link', info.skip ? 'PASS' : 'WARN', info.skip ? 'aanwezig' : 'ontbreekt');
      add('interne ankers', info.brokenAnchors.length ? 'FAIL' : 'PASS', info.brokenAnchors.length ? info.brokenAnchors.join(', ') : 'alle #-links hebben een doel');
      add('render-blocking scripts', info.blocking ? 'WARN' : 'PASS', `${info.blocking} in <head>`);
    }
    add('viewport-meta', info.viewport ? 'PASS' : 'FAIL', '', vp.name);
    add('alt-teksten', info.imgsNoAlt ? 'FAIL' : 'PASS', `${info.imgsNoAlt} afbeelding(en) zonder alt`, vp.name);
    add('afmetingen afbeeldingen', info.imgsNoSize ? 'WARN' : 'PASS', `${info.imgsNoSize} zonder width/height (CLS-risico)`, vp.name);
    add('geen horizontale scroll', info.overflowX ? 'FAIL' : 'PASS', '', vp.name);
    add('LCP', info.lcp <= 2500 ? 'PASS' : info.lcp <= 4000 ? 'WARN' : 'FAIL', `${info.lcp} ms (lokaal gemeten)`, vp.name);
    add('CLS', info.cls <= 0.1 ? 'PASS' : info.cls <= 0.25 ? 'WARN' : 'FAIL', String(info.cls), vp.name);
    add('overdracht', bytes <= 1_500_000 ? 'PASS' : 'WARN', `${Math.round(bytes / 1024)} KB in ${requests} requests`, vp.name);
    add('JavaScript-fouten', errors.length ? 'FAIL' : 'PASS', errors.length ? [...new Set(errors)].slice(0, 3).join(' | ') : 'geen', vp.name);
    add('ontbrekende bestanden', notFound.length ? 'FAIL' : 'PASS', notFound.length ? notFound.slice(0, 3).join(', ') : 'geen 4xx/5xx', vp.name);

    if (axePath) {
      await page.addScriptTag({ path: axePath });
      const axe = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help }));
      });
      const serious = axe.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      add('toegankelijkheid (axe WCAG 2.1 AA)', serious.length ? 'FAIL' : axe.length ? 'WARN' : 'PASS',
        axe.length ? axe.map((v) => `${v.id}[${v.impact}]x${v.n}`).join(', ') : 'geen overtredingen', vp.name);
    } else {
      add('toegankelijkheid (axe)', 'SKIP', 'axe-core niet gevonden: npm i -D axe-core', vp.name);
    }
    if (shots) {
      // Eerst door de pagina scrollen zodat scroll-reveals (ScrollTrigger) hun eindtoestand bereiken
      const H = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y <= H; y += 400) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(120); }
      await page.waitForTimeout(1200);
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(shots, `${vp.name}.png`), fullPage: true });
    }
    await ctx.close();
  }
  await browser.close();
  if (server) server.close();

  const icon = { PASS: '✔', WARN: '!', FAIL: '✘', SKIP: '-' };
  for (const r of results) console.log(` ${icon[r.status]} [${r.status}] ${r.check}${r.viewport ? ` (${r.viewport})` : ''}: ${r.detail}`);
  const failed = results.some((r) => r.status === 'FAIL' || (has('--strict') && r.status === 'WARN'));
  console.log(`RESULTAAT: ${failed ? 'AFGEKEURD' : 'GOEDGEKEURD'} (${results.filter((r) => r.status === 'PASS').length}/${results.length} geslaagd)`);
  const jsonOut = arg('--json');
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ url, passed: !failed, results }, null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((e) => fail(e.stack || e.message));
