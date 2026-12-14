---
name: threejs-3d
description: Interactieve 3D-objecten, belichting, materialen, camerabewegingen en 3D-logoanimaties met Three.js - zowel voor video (frame-exact gerenderd naar MP4 of transparante overlay) als voor websites (interactieve product-viewer, 3D-hero). Gebruik voor geëxtrudeerde SVG-logo's in 3D, productrotaties, GLTF-modellen, camera-fly-throughs en WebGL-scènes. Use for Three.js / WebGL 3D work.
---

# Three.js 3D

Sjabloon `templates/logo3d/` (three 0.187.0): je **eigen SVG-logo** wordt geëxtrudeerd (bevel, metaal/clearcoat-materiaal),
met key/rim/hemisphere-licht, omgevingsreflecties (RoomEnvironment), schaduw, camera-dolly en claim-tekst.
`window.__seek(t)` maakt het frame-exact renderbaar.

## Snel starten (video)
```bash
cp -r ~/.claude/skills/threejs-3d/templates/logo3d ./logo3d && cd logo3d && npm install
cp ~/logo.svg assets/logo.svg            # alleen gevulde paden worden geëxtrudeerd
R=~/.claude/skills/hyperframes-video/scripts/render-html.mjs
node $R --input index.html --out out/logo.mp4                              # 1920x1080
node $R --input index.html --4k --out out/logo-4k.mp4                      # 3840x2160
node $R --input index.html --aspect 9:16 --out out/logo-9x16.mp4
node $R --input index.html --query transparent=1 --alpha --out out/logo.mov  # overlay voor OBS/montage
```
Voor websites: zie `website-animator` (`templates/product-viewer`) en de hero in `website-developer`.

## Richtlijnen
- Belichting: key (warm, met schaduw) + rim (koel, achter) + zwakke hemisphere. Gebruik `ACESFilmicToneMapping`.
- Materiaal voor logo's: `MeshPhysicalMaterial` met `metalness` 0.6-0.9, `roughness` 0.15-0.35, `clearcoat` 1.
- Animatie als functie van tijd `renderAt(t)` (geen `Date.now()` in je scène): dan is renderen deterministisch.
- Gebruik `preserveDrawingBuffer: true` voor het renderen naar video.
- Web: `setPixelRatio(min(dpr, 1.75))`, pauzeer buiten beeld, lazy `import()`, en respecteer `prefers-reduced-motion`.
- GLTF-modellen: `three/addons/loaders/GLTFLoader.js`; comprimeer met gltf-transform/Draco voor het web.

## Foutafhandeling
- Zwart beeld bij headless renderen: de renderer gebruikt SwiftShader. Controleer `window.__ready` (SVG/model geladen?).
- "Failed to resolve module specifier three": de importmap ontbreekt, of `npm install` is niet uitgevoerd.
- Een SVG met alleen strokes extrudeert niets: zet de strokes eerst om naar paden (Inkscape: Path > Stroke to Path).

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- FFmpeg met libass
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- GPU optioneel (anders SwiftShader-software-rendering)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/threejs-3d/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- 3D-modellen, HDRI's en texturen alleen met passende licentie (CC0/CC-BY met naamsvermelding); geen merkmodellen zonder toestemming.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- three is vastgepind; lees bij updates de migratiegids (github.com/mrdoob/three.js/wiki/Migration-Guide).
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- threejs.org/docs
- threejs.org/examples
- khronos.org/gltf
