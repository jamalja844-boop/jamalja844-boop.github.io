#!/usr/bin/env node
/**
 * render-html.mjs — render een HTML/CSS/JS-animatie frame-exact naar MP4 (of transparante MOV/WebM).
 *
 * Werkt met GSAP, Anime.js, mo.js, Rough.js, Three.js, CSS-animaties en Web Animations:
 * de pagina krijgt een virtuele klok (performance.now, Date.now, requestAnimationFrame,
 * setTimeout/setInterval en document.getAnimations()), zodat elk frame exact op t = n/fps staat.
 *
 * Pagina-contract (allemaal optioneel):
 *   window.__ready   Promise die resolved als fonts/textures geladen zijn
 *   window.__seek(t) als aanwezig wordt dit per frame aangeroepen (t in seconden) i.p.v. de klok
 *   window.__duration  duur in seconden als --duration niet is opgegeven
 *   HyperFrames-formaat: [data-composition-id][data-duration] + window.__timelines worden herkend
 *
 * Gebruik:
 *   node render-html.mjs --input pagina.html --out video.mp4 [--width 1920 --height 1080 --fps 30
 *        --duration 8 --audio muziek.mp3 --crf 18 --alpha --format png|jpeg --root <map> --scale 1
 *        --aspect 16:9|9:16|1:1|4:5 --4k --query "transparent=1"]
 *
 * Vereist: Node 18+, FFmpeg, en Playwright (npm i -D playwright && npx playwright install chromium).
 * Gebruik CHROMIUM_PATH=/pad/naar/chrome om een bestaande Chromium te gebruiken.
 */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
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
const dbg = (...m) => { if (process.env.STUDIO_DEBUG) console.error('[debug]', ...m); };

function parseArgs(argv) {
  const o = { width: 1920, height: 1080, fps: 30, crf: 18, format: 'png', scale: 1 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const next = () => { const v = argv[++i]; if (v === undefined) fail(`waarde ontbreekt voor ${k}`); return v; };
    switch (k) {
      case '--input': case '-i': o.input = next(); break;
      case '--out': case '-o': o.out = next(); break;
      case '--width': o.width = +next(); break;
      case '--height': o.height = +next(); break;
      case '--fps': o.fps = +next(); break;
      case '--duration': o.duration = +next(); break;
      case '--audio': o.audio = next(); break;
      case '--crf': o.crf = +next(); break;
      case '--format': o.format = next(); break;
      case '--root': o.root = next(); break;
      case '--scale': o.scale = +next(); break;
      case '--alpha': o.alpha = true; break;
      case '--query': o.query = next().replace(/^\?/, ''); break;
      case '--aspect': {
        const [a, r] = [next(), 1080];
        const map = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] };
        if (!map[a]) fail(`onbekende aspect ${a}`);
        [o.width, o.height] = map[a]; break;
      }
      case '--4k': o.scale = 2; break;
      case '-h': case '--help': console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('*/')[0]); process.exit(0);
      default: fail(`onbekende optie ${k}`);
    }
  }
  if (!o.input || !o.out) fail('gebruik: --input pagina.html --out video.mp4 (zie --help)');
  return o;
}

function fail(msg, code = 1) { console.error(`FOUT: ${msg}`); process.exit(code); }

function loadPlaywright() {
  const pw = requireAny(['playwright', 'playwright-core', '@playwright/test']);
  if (!pw) fail('Playwright niet gevonden. Installeer: npm i -D playwright && npx playwright install chromium (in je project of in ~/.claude/studio)');
  return pw;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm' };

function serve(root) {
  const rootAbs = path.resolve(root);
  const server = http.createServer((req, res) => {
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = path.resolve(rootAbs, '.' + url);
      if (!file.startsWith(rootAbs)) { res.writeHead(403).end(); return; } // geen path traversal
      const f = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
      if (!fs.existsSync(f)) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    } catch { res.writeHead(500).end(); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// Virtuele klok die vóór alle paginascripts wordt geïnjecteerd.
const VIRTUAL_TIME = `(() => {
  let now = 0; const epoch = 1700000000000;
  let rafId = 0; const raf = new Map();
  let timerId = 0; const timers = new Map();
  window.requestAnimationFrame = (cb) => { raf.set(++rafId, cb); return rafId; };
  window.cancelAnimationFrame = (id) => raf.delete(id);
  performance.now = () => now;
  const RD = Date;
  class VDate extends RD { constructor(...a) { if (a.length) super(...a); else super(epoch + now); } static now() { return epoch + now; } }
  window.Date = VDate;
  window.setTimeout = (fn, ms = 0, ...args) => { timers.set(++timerId, { at: now + Math.max(0, +ms || 0), fn, args }); return timerId; };
  window.setInterval = (fn, ms = 0, ...args) => { const id = ++timerId; timers.set(id, { at: now + Math.max(1, +ms || 1), fn, args, every: Math.max(1, +ms || 1) }); return id; };
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);
  window.__timelines = window.__timelines || {}; // HyperFrames-compositieformaat
  window.__vt = {
    advanceTo(ms) {
      // timers in volgorde afwerken
      for (let guard = 0; guard < 10000; guard++) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= ms && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        const [id, t] = next; now = t.at;
        if (t.every) t.at += t.every; else timers.delete(id);
        try { typeof t.fn === 'function' ? t.fn(...t.args) : 0; } catch (e) { console.error(e); }
      }
      now = ms;
      const cbs = [...raf.values()]; raf.clear();
      for (const cb of cbs) { try { cb(now); } catch (e) { console.error(e); } }
      if (document.getAnimations) for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = now; } catch {} }
    },
  };
})();`;

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(o.input)) fail(`invoer niet gevonden: ${o.input}`);
  if (o.audio && !fs.existsSync(o.audio)) fail(`audio niet gevonden: ${o.audio}`);
  if (spawnSync('ffmpeg', ['-version']).status !== 0) fail('FFmpeg niet gevonden in PATH');
  const { chromium } = loadPlaywright();
  const root = path.resolve(o.root || path.dirname(o.input));
  const rel = path.relative(root, path.resolve(o.input)).split(path.sep).join('/');
  if (rel.startsWith('..')) fail('--input moet binnen --root liggen');
  fs.mkdirSync(path.dirname(path.resolve(o.out)), { recursive: true });
  const html = fs.readFileSync(o.input, 'utf8');
  if (/["'(]\.?\/?node_modules\//.test(html) && !fs.existsSync(path.join(root, 'node_modules'))) {
    fail(`deze pagina laadt bibliotheken uit node_modules/, maar ${path.join(root, 'node_modules')} bestaat niet.\nVoer eerst uit: (cd ${root} && npm install)`);
  }

  const server = await serve(root);
  const port = server.address().port;
  const launch = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb'] };
  if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH;
  let browser;
  try { browser = await chromium.launch(launch); }
  catch (e) { server.close(); fail(`Chromium start niet: ${e.message.split('\n')[0]}\nTip: npx playwright install chromium`); }

  const errors = [];
  const page = await browser.newPage({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: o.scale });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(VIRTUAL_TIME);
  dbg('goto', rel);
  await page.goto(`http://127.0.0.1:${port}/${rel}${o.query ? '?' + o.query : ''}`, { waitUntil: 'load', timeout: 60000 });
  await page.evaluate(async () => { if (document.fonts) await document.fonts.ready; if (window.__ready) await window.__ready; });
  dbg('ready');
  // __ready kan ook op virtuele timers wachten; geef de klok één tik
  await page.evaluate(() => window.__vt.advanceTo(0));

  const duration = o.duration ?? (await page.evaluate(() => {
    if (window.__duration) return window.__duration;
    const root = document.querySelector('[data-composition-id][data-duration]');
    return root ? parseFloat(root.dataset.duration) : null;
  })) ?? null;
  // HyperFrames: gepauzeerde GSAP-timelines in window.__timelines -> exact seeken
  await page.evaluate(() => {
    const tls = Object.values(window.__timelines || {});
    if (typeof window.__seek !== 'function' && tls.length) {
      window.__seek = (t) => { for (const tl of tls) { try { tl.seek(t, false); } catch {} } };
    }
  });
  if (!duration || duration <= 0) { await browser.close(); server.close(); fail('geen duur: geef --duration of zet window.__duration' + (errors.length ? '\nPaginafouten:\n  - ' + errors.slice(0, 5).join('\n  - ') : '')); }
  const hasSeek = await page.evaluate(() => typeof window.__seek === 'function');
  const frames = Math.round(duration * o.fps);
  const W = Math.round(o.width * o.scale), H = Math.round(o.height * o.scale);
  const fmt = o.alpha ? 'png' : o.format;

  const outExt = path.extname(o.out).toLowerCase();
  let venc;
  if (o.alpha && outExt === '.webm') venc = ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30'];
  else if (o.alpha) venc = ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le'];
  else venc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(o.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(o.fps),
    '-c:v', fmt === 'png' ? 'png' : 'mjpeg', '-i', '-'];
  if (o.audio) args.push('-i', o.audio);
  args.push('-vf', `scale=${W}:${H}:flags=lanczos`, ...venc, '-r', String(o.fps));
  if (o.audio) args.push('-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-shortest');
  args.push(o.out);
  dbg('ffmpeg', args.join(' '));
  const ffm = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'pipe'] });
  let ffErr = '';
  ffm.stderr.on('data', (d) => { ffErr += d; });
  const ffDone = new Promise((ok) => ffm.on('close', ok));

  const t0 = Date.now();
  for (let f = 0; f < frames; f++) {
    const t = f / o.fps;
    if (hasSeek) await page.evaluate((tt) => { window.__vt.advanceTo(tt * 1000); window.__seek(tt); }, t); // returnwaarde negeren: GSAP-timelines zijn thenable
    else await page.evaluate((ms) => window.__vt.advanceTo(ms), t * 1000);
    const buf = await page.screenshot({ type: fmt === 'png' ? 'png' : 'jpeg', quality: fmt === 'png' ? undefined : 95,
      omitBackground: !!o.alpha, animations: 'allow', caret: 'hide' });
    if (!ffm.stdin.write(buf)) await new Promise((ok) => ffm.stdin.once('drain', ok));
    if (process.stderr.isTTY && f % o.fps === 0) process.stderr.write(`\r  frame ${f}/${frames}`);
  }
  ffm.stdin.end();
  const code = await ffDone;
  await browser.close();
  server.close();
  if (code !== 0) fail(`ffmpeg faalde (exit ${code}): ${ffErr.slice(-800)}`, 2);
  if (errors.length) console.warn(`Waarschuwing: ${errors.length} JS-fout(en) in de pagina:\n  - ${[...new Set(errors)].slice(0, 5).join('\n  - ')}`);
  console.log(`OK ${o.out} (${W}x${H}, ${o.fps} fps, ${duration}s, ${frames} frames, ${((Date.now() - t0) / 1000).toFixed(1)}s render, ${hasSeek ? '__seek' : 'virtuele klok'})`);
  if (errors.length && process.env.STRICT_JS) process.exit(3);
}

main().catch((e) => fail(e.stack || e.message, 2));
