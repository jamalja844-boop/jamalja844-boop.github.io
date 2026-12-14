#!/usr/bin/env node
/**
 * review.mjs — één UI-review voor een website of web-app (lokaal; er wordt niets gepubliceerd of verstuurd).
 *
 * Combineert:
 *   1. Screenshots in echte Chromium (mobiel 390, tablet 768, desktop 1440; boven de vouw + volledige pagina)
 *   2. Unslop Anything-detector op de broncode (generiek/AI-ogend ontwerp, toegankelijkheid, motion)
 *   3. website-developer/audit.mjs (WCAG via axe, SEO, LCP/CLS, JS-fouten, geheimen)
 *   4. Snelle visuele checks per viewport: horizontale scroll, te kleine tikdoelen (<44px), te kleine tekst (<12px),
 *      afbeeldingen zonder alt, prefers-reduced-motion respecteert (geen lopende CSS-animaties met reduce)
 *
 * Gebruik:
 *   node review.mjs --dir dist --src . --out ui-review/
 *   node review.mjs --url http://localhost:5173/ --src src --out ui-review/
 *   opties: --skip-audit  --skip-unslop  --platform web|mobile  --json
 * Uitvoer: <out>/REVIEW.md, <out>/review.json, <out>/shots/*.png
 * Exitcode: 0 = geen blokkerende problemen, 1 = problemen gevonden, 2 = gebruiksfout.
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILLS = process.env.CLAUDE_SKILLS_DIR || path.resolve(HERE, '../..');
const roots = [import.meta.url, path.join(process.cwd(), 'noop.js'), path.join(os.homedir(), '.claude', 'studio', 'noop.js')];
const requireAny = (names) => { for (const r of roots) for (const n of names) { try { return createRequire(r)(n); } catch {} } return null; };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const fail = (m) => { console.error(`FOUT: ${m}`); process.exit(2); };

const findSkill = (name, rel) => {
  for (const base of [SKILLS, path.join(os.homedir(), '.claude', 'skills')]) {
    const p = path.join(base, name, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve(dir) {
  const root = path.resolve(dir);
  const srv = http.createServer((req, res) => {
    let f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return res.writeHead(404).end('404');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

const findings = [];
const add = (area, status, detail) => findings.push({ area, status, detail });

async function main() {
  const dir = arg('--dir'); let url = arg('--url');
  const out = path.resolve(arg('--out', 'ui-review'));
  const src = arg('--src');
  if (!dir && !url) fail('geef --dir <buildmap> of --url <adres>');
  if (dir && !fs.existsSync(path.join(dir, 'index.html'))) fail(`${dir}/index.html niet gevonden`);
  fs.mkdirSync(path.join(out, 'shots'), { recursive: true });

  // 1. Unslop Anything
  if (!has('--skip-unslop')) {
    const det = findSkill('unslop-anything', 'scripts/detect.js');
    const target = src || dir;
    if (!det) add('unslop', 'WARN', 'unslop-anything niet geïnstalleerd (zie skill-manager: install-official unslop-anything)');
    else {
      const r = spawnSync('node', [det, target, '--platform', arg('--platform', 'web'), '--json'], { encoding: 'utf8', maxBuffer: 64 << 20 });
      let data = null; try { data = JSON.parse(r.stdout); } catch {}
      if (r.status === 1 || !data) add('unslop', 'WARN', `detector gaf een fout: ${(r.stderr || '').trim().slice(0, 200)}`);
      else {
        const list = data.findings || data.results || [];
        fs.writeFileSync(path.join(out, 'unslop.json'), JSON.stringify(data, null, 2));
        if (!list.length) add('unslop', 'PASS', `geen generieke/AI-ogende patronen in ${target}`);
        for (const f of list.slice(0, 40)) {
          const sev = f.severity || f.level || 'minor';
          add('unslop', sev === 'critical' || sev === 'noticeable' ? 'FAIL' : 'WARN',
            `${f.rule || f.ruleId || f.id}: ${f.message || f.title || ''} (${f.file || f.path || ''}${f.line ? ':' + f.line : ''})`);
        }
      }
    }
  }

  // 2. Screenshots + visuele checks
  const { chromium } = requireAny(['playwright', 'playwright-core']) || {};
  if (!chromium) fail('Playwright niet gevonden (installeer via install.sh of npm i -D playwright)');
  let server;
  if (dir) { server = await serve(dir); url = `http://127.0.0.1:${server.address().port}/`; }
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const vps = [{ name: 'mobiel', w: 390, h: 844, m: true }, { name: 'tablet', w: 768, h: 1024, m: true }, { name: 'desktop', w: 1440, h: 900 }];
  for (const vp of vps) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: !!vp.m, hasTouch: !!vp.m });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(out, 'shots', `${vp.name}-vouw.png`) });
    // scroll door de pagina zodat scroll-animaties hun eindtoestand hebben
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, 'shots', `${vp.name}-volledig.png`), fullPage: true });
    const m = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const small = [...document.querySelectorAll('a,button,input,select,textarea,[role=button]')].filter(vis)
        .filter((el) => el.tabIndex >= 0 && !el.closest('[aria-hidden=true]') && el.getBoundingClientRect().right > 0 && !['checkbox', 'radio', 'hidden'].includes(el.type))
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width < 44 && r.height < 44 && !el.closest('p,li'); })
        .map((el) => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30));
      const tiny = new Set();
      document.querySelectorAll('body *').forEach((el) => { if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(el) && parseFloat(getComputedStyle(el).fontSize) < 12) tiny.add(el.tagName.toLowerCase()); });
      return { overflow: document.documentElement.scrollWidth - innerWidth, small, tiny: [...tiny],
        noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length };
    });
    add(`layout ${vp.name}`, m.overflow > 1 ? 'FAIL' : 'PASS', m.overflow > 1 ? `horizontale scroll (${m.overflow}px te breed)` : 'geen horizontale scroll');
    if (vp.m) add(`tikdoelen ${vp.name}`, m.small.length ? 'WARN' : 'PASS', m.small.length ? `${m.small.length} kleiner dan 44px: ${m.small.slice(0, 5).join(', ')}` : 'alle tikdoelen ≥ 44px');
    add(`tekstgrootte ${vp.name}`, m.tiny.length ? 'WARN' : 'PASS', m.tiny.length ? `tekst < 12px in: ${m.tiny.join(', ')}` : 'geen tekst kleiner dan 12px');
    if (m.noAlt) add(`afbeeldingen ${vp.name}`, 'FAIL', `${m.noAlt} afbeelding(en) zonder alt`);
    add(`JS-fouten ${vp.name}`, errs.length ? 'FAIL' : 'PASS', errs.length ? errs.slice(0, 3).join(' | ') : 'geen');
    await ctx.close();
  }
  // prefers-reduced-motion
  {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getTiming().iterations === Infinity || (a.effect?.getTiming().duration || 0) > 1000)).length);
    add('reduced-motion', running ? 'WARN' : 'PASS', running ? `${running} lange/oneindige animatie(s) lopen door bij prefers-reduced-motion` : 'geen lange animaties bij prefers-reduced-motion');
    await page.screenshot({ path: path.join(out, 'shots', 'reduced-motion.png') });
    await ctx.close();
  }
  await browser.close();

  // 3. Volledige audit
  if (!has('--skip-audit')) {
    const audit = findSkill('website-developer', 'scripts/audit.mjs');
    if (!audit) add('audit', 'WARN', 'website-developer/audit.mjs niet gevonden');
    else {
      // met --dir laat audit.mjs zelf serveren (spawnSync blokkeert onze eigen server)
      const r = spawnSync('node', [audit, ...(dir ? ['--dir', dir] : ['--url', url]), '--json', path.join(out, 'audit.json')], { encoding: 'utf8', maxBuffer: 64 << 20 });
      let a = []; try { a = JSON.parse(fs.readFileSync(path.join(out, 'audit.json'), 'utf8')).results || []; } catch {}
      const fails = a.filter((x) => x.status === 'FAIL');
      add('audit (WCAG/SEO/prestaties)', r.status === 0 ? 'PASS' : 'FAIL', r.status === 0 ? `${a.length} controles, geen FAIL` : fails.slice(0, 6).map((x) => `${x.check}${x.viewport ? ' [' + x.viewport + ']' : ''}: ${x.detail}`).join(' | ') || (r.stderr || '').slice(0, 200));
    }
  }
  if (server) server.close();

  const nFail = findings.filter((f) => f.status === 'FAIL').length, nWarn = findings.filter((f) => f.status === 'WARN').length;
  const icon = { PASS: '✔', WARN: '!', FAIL: '✘' };
  const md = [`# UI-review`, '', `- Pagina: ${dir ? dir : url}`, `- Bron (Unslop): ${src || dir || '-'}`, `- Datum: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    `- Uitslag: **${nFail ? 'AFGEKEURD' : 'GOEDGEKEURD'}** (${nFail} fout, ${nWarn} waarschuwing)`, '',
    '| | Onderdeel | Bevinding |', '|---|---|---|', ...findings.map((f) => `| ${icon[f.status]} | ${f.area} | ${String(f.detail).replace(/\|/g, '\\|')} |`), '',
    '## Screenshots', ...fs.readdirSync(path.join(out, 'shots')).sort().map((f) => `- shots/${f}`), '',
    '## Volgende stap', 'Bekijk de screenshots zelf (Read-tool) voordat je iets goedkeurt; los FAIL op en beoordeel WARN met de gebruiker.', ''];
  fs.writeFileSync(path.join(out, 'REVIEW.md'), md.join('\n'));
  fs.writeFileSync(path.join(out, 'review.json'), JSON.stringify({ url: dir || url, findings, fail: nFail, warn: nWarn }, null, 2));
  for (const f of findings) console.log(`  ${icon[f.status]} ${f.area}: ${f.detail}`);
  console.log(`${nFail ? 'AFGEKEURD' : 'GOEDGEKEURD'}: ${nFail} fout, ${nWarn} waarschuwing → ${path.join(out, 'REVIEW.md')}`);
  process.exit(nFail ? 1 : 0);
}
main().catch((e) => fail(e.stack || e.message));
