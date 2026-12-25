#!/usr/bin/env node
// Export a Stageshow scene to MP4, WebM, GIF, PNG and single-file HTML.
// Everything is loaded from the sibling stageshow skill's own node_modules.
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'

const fail = (message) => { console.error(`stageshow-export: ${message}`); process.exit(1) }
const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    formats: { type: 'string', default: 'mp4,webm,gif,png,html' },
    size: { type: 'string', default: '1920x1080' },
    width: { type: 'string' },
    fps: { type: 'string', default: '30' },
    duration: { type: 'string' },
    'gif-width': { type: 'string', default: '720' },
    background: { type: 'string', default: '#ffffff' },
    out: { type: 'string', default: 'stageshow-export' },
    embed: { type: 'boolean', default: false },
  },
})

const name = positionals[0]
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.env.STAGESHOW_DIR ?? join(here, '..', '..', 'stageshow'))
if (!name || !/^[\w-]+$/.test(name)) fail('usage: node export.mjs <scene> [--formats mp4,webm,gif,png,html] [--size 1920x1080]')
if (!existsSync(join(root, 'examples', name, 'index.tsx'))) fail(`no scene at ${join(root, 'examples', name, 'index.tsx')}`)
if (!existsSync(join(root, 'node_modules', 'vite'))) fail(`run "npm install" in ${root} first`)

const KNOWN = ['mp4', 'webm', 'gif', 'png', 'html']
const formats = o.formats.split(',').map((f) => f.trim().toLowerCase()).filter(Boolean)
const unknown = formats.filter((f) => !KNOWN.includes(f))
if (!formats.length || unknown.length) fail(`unknown format "${unknown.join(', ')}"; choose from ${KNOWN.join(', ')}`)
const size = /^(\d+)x(\d+)$/.exec(o.size)
if (!size) fail('--size must look like 1920x1080')
const [W, H] = [Number(size[1]), Number(size[2])]
const fps = Number(o.fps)
const cssW = o.width ? Number(o.width) : W / 2
const gifW = Number(o['gif-width'])
const wanted = o.duration ? Number(o.duration) : null
if (W % 2 || H % 2) fail('--size needs even numbers')
if (![30, 60].includes(fps)) fail('--fps must be 30 or 60')
if (!(cssW > 0) || !(gifW > 0) || (wanted !== null && !(wanted > 0 && wanted <= 120))) fail('--width, --gif-width and --duration must be positive numbers (duration at most 120)')
const scale = W / cssW
const cssH = H / scale

const video = formats.some((f) => ['mp4', 'webm', 'gif'].includes(f))
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg'
if (video && spawnSync(ffmpeg, ['-version']).status !== 0) fail('ffmpeg not found. Install it (Windows: winget install Gyan.FFmpeg), open a new terminal, or use --formats html,png')

const req = createRequire(join(root, 'package.json'))
const load = (id) => import(pathToFileURL(req.resolve(id)).href)
const vite = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href)
const react = (await load('@vitejs/plugin-react')).default
const out = resolve(o.out)
mkdirSync(out, { recursive: true })
const made = []

// One entry for both uses: the recorder's page and the HTML file.
const css = `*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:${/^[#\w(),.%\s-]+$/.test(o.background) ? o.background : fail('--background is not a color')}}
body{display:grid;place-content:center;grid-template-columns:minmax(0,1fr);min-height:100vh;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
#scene>.ss-fit{margin-inline:auto}
#bar{display:flex;justify-content:center;gap:8px;padding:16px}
#bar button{min-height:44px;min-width:44px;padding:0 18px;border:1px solid #d5dde4;border-radius:10px;background:#fff;color:#1a2a33;font:500 14px/1 inherit;font-family:inherit;cursor:pointer}
#bar button:hover{background:#f3f6f9}#bar button:focus-visible{outline:2px solid #1b6ca8;outline-offset:2px}`
const p = (...parts) => JSON.stringify(join(root, ...parts).replaceAll('\\', '/'))
const entry = (controls) => `
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
${controls ? `import { installVirtualClock } from ${p('kit', 'clock.ts')}
import { createPlayback, createFrameDriver } from ${p('playground', 'playback.ts')}
const raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window), now = performance.now.bind(performance)
let wake = () => {}
const clock = installVirtualClock({ onLayout: () => wake() })
const playback = createPlayback(clock, { now, hidden: () => document.hidden, onFrame() {}, onError: console.error })
let playing = true, speed = 1
const driver = createFrameDriver({ running: () => playback.isPlaying() || (playback.isVisible() && clock.layoutPending), request: raf, cancel: caf,
  tick: (t) => playback.isPlaying() ? playback.tick(t) : playback.place() })
wake = driver.sync
const apply = () => { playback.set({ playing, speed, visible: true }); driver.sync() }
document.addEventListener('visibilitychange', apply)
const play = document.getElementById('play'), rate = document.getElementById('speed')
play.onclick = () => { playing = !playing; play.textContent = playing ? 'Pauzeren' : 'Afspelen'; apply() }
rate.onclick = () => { speed = { 1: 0.5, 0.5: 0.25, 0.25: 1 }[speed]; rate.textContent = String(speed).replace('.', ',') + '×'; rate.setAttribute('aria-label', 'Snelheid ' + rate.textContent); apply() }
document.getElementById('replay').onclick = () => { playing = true; play.textContent = 'Pauzeren'; mount(); apply() }` : ''}
let app
const mount = () => { app?.unmount(); app = createRoot(document.getElementById('scene')); app.render(createElement(Demo)) }
// After the clock is installed: the scene must only ever see one clock
const { default: Demo } = await import(${p('examples', name, 'index.tsx')})
mount()
${controls ? 'apply()' : ''}`

async function bundle(controls) {
  const id = 'virtual:stageshow-export'
  const result = await vite.build({
    root, configFile: false, logLevel: 'error', publicDir: false,
    plugins: [react(), { name: 'entry', resolveId: (x) => (x === id ? `${root.replaceAll('\\', '/')}/__export.js` : null), load: (x) => (x.endsWith('/__export.js') ? entry(controls) : null) }],
    build: { write: false, target: 'es2022', assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, rollupOptions: { input: id, output: { inlineDynamicImports: true, format: 'es' } } },
  })
  const files = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
  const js = files.filter((f) => f.type === 'chunk').map((f) => f.code).join('\n').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3C!--')
  const styles = files.filter((f) => f.type === 'asset' && f.fileName.endsWith('.css')).map((f) => f.source).join('\n').replace(/<\/(style)/gi, '<\\/$1')
  const bar = controls ? '<div id="bar"><button id="play" type="button">Pauzeren</button><button id="replay" type="button">Opnieuw</button><button id="speed" type="button" aria-label="Snelheid 1×">1×</button></div>' : ''
  return `<!doctype html>\n<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title><link rel="icon" href="data:,"><style>${css}\n${styles}</style></head><body><main><div id="scene"></div>${bar}</main><script type="module">${js}</script></body></html>\n`
}

const add = (file) => { made.push(file); console.log(`  ${file}  ${(statSync(file).size / 1048576).toFixed(2)} MB`) }
if (formats.includes('html')) {
  const file = join(out, `${name}.html`)
  writeFileSync(file, await bundle(!o.embed))
  add(file)
}

if (video || formats.includes('png')) {
  const temp = mkdtempSync(join(tmpdir(), 'stageshow-export-'))
  const pwEntry = await load('playwright-core')
  const chromium = pwEntry.chromium ?? pwEntry.default.chromium
  let browser
  try {
    const page = join(temp, 'page.html')
    writeFileSync(page, await bundle(false))
    const esbuild = await import(pathToFileURL(createRequire(join(root, 'node_modules/vite/package.json')).resolve('esbuild')).href)
    const source = (await esbuild.transform(readFileSync(join(root, 'kit/clock.ts'), 'utf8').replace(/^export /gm, ''), { loader: 'ts' })).code
    const init = `(() => { ${source}\n installVirtualClock({ fps: ${fps}, epoch: Date.UTC(2026, 0, 9, 8, 41) }) })()`
    const chrome = process.env.CHROME_PATH
    const launch = async () => {
      if (chrome) return chromium.launch({ executablePath: chrome })
      for (const channel of ['chrome', 'msedge']) try { return await chromium.launch({ channel }) } catch { /* try the next */ }
      return fail('no Chrome or Edge found; install Google Chrome or set CHROME_PATH')
    }
    browser = await launch()
    const open = async (reduced) => {
      const context = await browser.newContext({ viewport: { width: Math.round(cssW), height: Math.round(cssH) }, deviceScaleFactor: scale, reducedMotion: reduced ? 'reduce' : 'no-preference' })
      const tab = await context.newPage()
      const errors = []
      tab.on('pageerror', (e) => errors.push(e.message))
      if (!reduced) await tab.addInitScript(init)
      await tab.goto(pathToFileURL(page).href)
      await tab.waitForSelector('.ss-stage', { timeout: 15000 }).catch(() => fail(`the scene did not render: ${errors.join('; ')}`))
      await tab.evaluate(() => document.fonts.ready.then(() => {}))
      return tab
    }
    if (formats.includes('png')) {
      const tab = await open(true)
      await tab.waitForTimeout(400)
      const file = join(out, `${name}-poster.png`)
      await tab.screenshot({ path: file })
      await tab.context().close()
      add(file)
    }
    if (video) {
      // Scout the second loop: the first one can hold one-time entrances (a
      // chart drawing itself in), which would jump where the video repeats
      const scout = await open(false)
      const { from, count } = await scout.evaluate(async ({ limit, wantedFrames }) => {
        const c = window.__stageshow.clock
        const stage = document.querySelector('.ss-stage')
        const starts = []
        let first = null, last = null
        for (let f = 1; f <= limit * Math.max(1, starts.length); f++) {
          await c.step(1)
          const m = stage.getAttribute('data-mark')
          if (m && m !== last) {
            first ??= m
            if (m === first) starts.push(f)
            if (wantedFrames) return { from: f, count: wantedFrames }
            if (starts.length === 3) return { from: starts[1], count: starts[2] - starts[1] }
          }
          last = m
        }
        // No repeating mark: a scene that plays once, or has no marks
        return { from: starts[0] ?? 1, count: wantedFrames ?? limit }
      }, { limit: (wanted ?? 40) * fps, wantedFrames: wanted ? Math.round(wanted * fps) : null })
      await scout.context().close()
      console.log(`  ${count} frames, ${(count / fps).toFixed(2)} s at ${fps} fps, ${W}x${H}`)
      // The clock is deterministic, so tabs can each render their own stretch
      const jobs = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)))
      await Promise.all(Array.from({ length: jobs }, async (_, j) => {
        const a = Math.floor((count * j) / jobs), b = Math.floor((count * (j + 1)) / jobs)
        const tab = await open(false)
        await tab.evaluate((n) => window.__stageshow.clock.step(n), from + a)
        for (let i = a; i < b; i++) {
          if (i > a) await tab.evaluate(() => window.__stageshow.clock.step(1))
          await tab.screenshot({ path: join(temp, `f${String(i).padStart(5, '0')}.png`) })
        }
        await tab.context().close()
      }))
      const encodes = []
      const run = (file, args) => encodes.push(promisify(execFile)(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(temp, 'f%05d.png'), ...args, file]).then(() => add(file)))
      const color = ['-vf', `scale=${W}:${H}:out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
      if (formats.includes('mp4')) run(join(out, `${name}.mp4`), [...color, '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-movflags', '+faststart'])
      if (formats.includes('webm')) run(join(out, `${name}.webm`), [...color, '-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0', '-row-mt', '1', '-cpu-used', '4'])
      if (formats.includes('gif')) run(join(out, `${name}.gif`), ['-filter_complex', `fps=15,scale=${gifW}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-loop', '0'])
      await Promise.all(encodes)
    }
  } finally {
    await browser?.close()
    rmSync(temp, { recursive: true, force: true })
  }
}
console.log(`Done: ${made.length} file(s) in ${out}`)
