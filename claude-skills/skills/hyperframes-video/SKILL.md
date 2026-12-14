---
name: hyperframes-video
description: HTML, CSS en JavaScript omzetten naar professionele MP4-video's (ook transparante MOV/WebM-overlays). Gebruik voor video's die als webpagina worden gebouwd (GSAP-timelines, CSS-animaties, Three.js, Anime.js, mo.js, Rough.js), HeyGen HyperFrames-composities (data-composition-id, window.__timelines), lower-thirds, titelkaarten, social clips en geanimeerde overlays voor OBS. Use when turning HTML/CSS/JS into a rendered video.
---

# HyperFrames Video: HTML → MP4

Twee render-routes:

1. **Officiële HyperFrames CLI** (HeyGen, Apache-2.0, `npx hyperframes`): studio-preview, lint/check, render.
2. **Lokale renderer** `scripts/render-html.mjs`: werkt met elke HTML-pagina (Playwright + FFmpeg) en geeft frame-exacte output via een virtuele klok. Hij herkent ook het HyperFrames-formaat.

## Wanneer gebruiken
- Typografie- en motion-design-video's, productpromo's, lower-thirds, titelkaarten, data-animaties.
- Als render-backend voor `gsap-motion`, `animejs-motion`, `mojs-effects`, `roughjs-animation` en `threejs-3d`.

## Snel starten
```bash
cp -r ~/.claude/skills/hyperframes-video/templates/promo ./mijn-video && cd mijn-video
npm install                                   # kopieert GSAP lokaal naar vendor/ (geen CDN nodig)
# eigen foto in assets/photo.jpg, teksten in index.html aanpassen
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --out out/promo.mp4
# of officieel:
HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@0.10.42 check && npx --yes hyperframes@0.10.42 render -o out/promo.mp4
```

Renderer-opties: `--width/--height` of `--aspect 16:9|9:16|1:1|4:5`, `--4k` (scale 2), `--fps`, `--duration`,
`--audio muziek.mp3`, `--alpha` (transparant: `.mov` ProRes 4444 of `.webm` VP9), `--query transparent=1`, `--crf`.

## Pagina-contract (render-html.mjs)
- `window.__duration = 8`, of een root met `data-composition-id` en `data-duration`.
- `window.__seek = (t) => tl.seek(t)` voor exact seeken (aanbevolen). Gebruik geen returnwaarde: GSAP-timelines zijn "thenable".
- `window.__ready = Promise` wanneer fonts, textures of modellen async laden.
- Zonder `__seek` stuurt een virtuele klok `requestAnimationFrame`, `performance.now`, `Date`, timers en CSS/WAAPI-animaties aan.
- HyperFrames: `window.__timelines["main"] = gsap.timeline({ paused: true })` wordt automatisch geseekt.

## Regels
- `npx hyperframes init` **altijd met `--skip-skills`** (anders installeert het zelf skills in `~/.claude/skills`).
- Zet `HYPERFRAMES_NO_TELEMETRY=1` en `DO_NOT_TRACK=1`. Gebruik geen `share`/`publish` zonder expliciete toestemming (dat uploadt naar HeyGen).
- Geen CSS-`transform` op elementen die GSAP ook transformeert (de linter vangt dit: `gsap_css_transform_conflict`).
- Gebruik lokale bibliotheken (`node_modules/` of `vendor/`): renders mogen niet afhangen van een CDN.
- Daarna: audio mixen en QC via `ffmpeg-studio`.

## Foutafhandeling
| Melding | Oplossing |
|---|---|
| `Playwright niet gevonden` | `npm i -D playwright && npx playwright install chromium` (of het installatiescript draaien) |
| `deze pagina laadt bibliotheken uit node_modules/...` | `npm install` in de projectmap |
| `geen duur` | `--duration` meegeven of `window.__duration` zetten; ook paginafouten worden getoond |
| Zwart WebGL-beeld | de renderer start met SwiftShader-flags; zet `preserveDrawingBuffer: true` |
| Eigen Chrome gebruiken | `CHROMIUM_PATH=/pad/naar/chrome` (HyperFrames CLI: `HYPERFRAMES_BROWSER_PATH`) |

Zie `README.md` en `tests/test.sh`.
