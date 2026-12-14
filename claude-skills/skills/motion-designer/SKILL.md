---
name: motion-designer
description: Motion graphics en animaties - kinetische typografie, logo-animaties, lower-thirds, titelkaarten, iconen- en UI-animaties, deeltjes/bursts, handgetekende uitleg, geanimeerde diagrammen en grafieken, overgangen en transparante overlays - waarbij automatisch de beste engine wordt gekozen (GSAP, Anime.js, mo.js, Rough.js via de HyperFrames-renderer, Motion Canvas, Manim, Remotion of officiële HyperFrames-registryblokken) en frame-exact naar MP4/MOV wordt gerenderd in 16:9, 9:16 of 1:1, Full HD of 4K. Gebruik bij "animeer mijn logo", "motion graphic", "geanimeerde titel", "uitlegvideo met animaties", "lower third", "overlay voor OBS". Use for motion design and animated graphics.
---

# Motion-designer (workflow)

## Engine kiezen
| Wat | Engine (skill) | Waarom |
|---|---|---|
| Timeline met tekst, logo, overgangen | **GSAP** (`gsap-motion`, sjabloon `timeline`) | nauwkeurige timelines, SplitText, easing |
| Logo-SVG tekenen/morphen, letters per stuk | **Anime.js** (`animejs-motion`, `logo-text`) | licht, SVG-draw, stagger |
| Bursts, confetti, accenten | **mo.js** (`mojs-effects`, `effects`) | deeltjes/shapes; transparant als overlay |
| Whiteboard / handgetekend | **Rough.js** (`roughjs-animation`, `sketch`) | schetsstijl die zichzelf tekent |
| Stap-voor-stap uitleg, code, diagrammen | **Motion Canvas** (`motion-canvas`, `explainer`) | generator-timing, editor |
| Grafieken, wiskunde, infographics, meertalige titels | **Manim** (`manim-animation`, `scenes.py`) | exacte diagrammen; ook ar/pl/tr |
| 3D | skill `3d-animation` | Three.js |
| Seriematig/data-gedreven, React | **Remotion** (officiële `remotion-*`) | props, Studio |
| Kant-en-klare effecten (glitch, captions, charts, transitions) | **HyperFrames registry** (officiële `hyperframes-registry`) | ±450 blokken |

## Renderen (HTML-engines)
```bash
R=~/.claude/skills/hyperframes-video/scripts/render-html.mjs
cp -r ~/.claude/skills/gsap-motion/templates/timeline ./titel && cd titel && npm install
node $R --input index.html --out out/titel.mp4                      # 1920x1080, 30 fps
node $R --input index.html --aspect 9:16 --out out/titel-9x16.mp4    # verticaal
node $R --input index.html --4k --out out/titel-4k.mp4               # 3840x2160
node $R --input index.html --alpha --out out/overlay.mov             # transparant (ProRes 4444) voor montage/OBS
node $R --input index.html --audio muziek.mp3 --out out/met-audio.mp4
```
Motion Canvas: `node ~/.claude/skills/motion-canvas/scripts/render.mjs --project . --out out/uitleg.mp4`.
Manim: `~/.claude/studio/.venv/bin/python -m manim -qh scenes.py Infographic` (`-qk` = 4K, `-r 1080,1920` = 9:16).

## Ontwerpregels
Eén idee per shot · 12 principes (anticipatie, easing, overlap) · leesbaarheid: tekst ≥ 1,5 s in beeld, max. 2 regels ·
huisstijlkleuren en -fonts (via `website-designer` tokens) · geen generieke "AI-look" (paarse gradients, overdreven glow) ·
veilige marges (`social-video/scripts/safezone.py`) · beweging met doel; loops naadloos.

## Werkwijze
1. Storyboard in tekst (shots, duur, tekst, beweging). 2. Sjabloon kopiëren en aanpassen. 3. Render een korte proef (`--width 640 --height 360`).
4. Bekijk frames (`studio.py thumbnail … --at t`) en controleer met de gebruiker. 5. Eindrender + QC (`qc.py`).

## Voorbeelden
- "Animeer mijn logo voor een intro van 5 s" → Anime.js `logo-text` met eigen SVG → mo.js-burst op het einde → render 16:9 + 9:16.
- "Lower-third voor mijn livestream" → GSAP-timeline met transparante achtergrond → `--alpha` → MOV in OBS.
- "Uitlegvideo over ons proces" → Motion Canvas `explainer` of Manim `Flowchart` → voice-over via `video-editor mix`.

## Installatievereisten
Node ≥ 20, Playwright/Chromium, FFmpeg; Manim in `~/.claude/studio/.venv` (+ cairo/pango). Controle: `system-check`.

## Foutdetectie
- Leeg/zwart beeld → animatie start pas na een event; gebruik `window.__ready` of render met `--duration`.
- Render hangt → `__seek` moet synchroon zijn (de renderer negeert een teruggegeven Promise van GSAP).
- Fonts verkeerd → lokale fonts via `@font-face` en `window.__ready = document.fonts.ready`.
- Manim `MathTex` fout → LaTeX ontbreekt; gebruik `Text`.

## Testprocedure
`bash ~/.claude/skills/motion-designer/tests/test.sh`: rendert GSAP, Anime.js en Rough.js naar MP4 (niet leeg, juiste resolutie) en een transparante mo.js-overlay.

## Beveiliging
Alles lokaal. Lettertypen en muziek alleen met licentie; logo's van derden niet zonder toestemming. GSAP is gratis (ook plugins) onder de GSAP Standard License — niet gebruiken in een concurrerende no-code animatietool.

## Onderhoud & updates
Versies per sjabloon vastgepind; updates via `skill-manager check-updates`. Documentatie: GSAP (gsap.com/docs), Anime.js (animejs.com/documentation), mo.js (mojs.github.io), Rough.js (roughjs.com), Motion Canvas (motioncanvas.io/docs), Manim (docs.manim.community), Remotion (remotion.dev/docs), HyperFrames (github.com/heygen-com/hyperframes).
