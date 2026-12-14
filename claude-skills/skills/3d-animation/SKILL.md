---
name: 3d-animation
description: 3D-animaties en 3D voor het web met Three.js - geëxtrudeerde 3D-logo's uit SVG, productrotaties en -showcases (GLTF/GLB), camerabewegingen, belichting en materialen (PBR, glas, metaal), 3D-hero's en interactieve product-viewers op websites, en frame-exacte video-export naar MP4 of transparante MOV in Full HD of 4K. Werkt zonder GPU via software-rendering (trager). Gebruik bij "3D-logo", "draaiend product", "3D-animatie", "3D op mijn website", "productviewer". Use for Three.js 3D animation for video and web.
---

# 3D-animatie (workflow)

## Routes
| Doel | Sjabloon | Uitvoer |
|---|---|---|
| 3D-logo-animatie (video) | `threejs-3d/templates/logo3d` (SVG → extrusie, belichting, camera) | MP4 1080p/4K, transparante MOV |
| Product draaien (video) | `logo3d` met `GLTFLoader` en eigen `.glb` | MP4 |
| Interactieve productviewer (web) | `website-animator/templates/product-viewer` | website-component met OrbitControls, lazy-loading |
| 3D-hero op een website | `website-developer/templates/vite-site` (`hero3d.ts`) | lazy geladen, pauzeert buiten beeld |

```bash
cp -r ~/.claude/skills/threejs-3d/templates/logo3d ./logo3d && cd logo3d && npm install
cp ~/pad/naar/logo.svg assets/logo.svg        # gesloten paden, één kleur per pad
npm run render          # out/logo3d.mp4 (1920x1080)
npm run render:4k       # 3840x2160
npm run render:alpha    # out/logo3d.mov (transparant, ProRes 4444)
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --aspect 9:16 --out out/logo3d-9x16.mp4
```

## Kwaliteitsregels
- Belichting: key + fill + rim, of een HDR-omgeving (`RoomEnvironment`); schaduwen alleen waar ze iets toevoegen.
- Materialen: `MeshPhysicalMaterial` (metaal/ruwheid) in huisstijlkleur; vermijd standaard-"chroom".
- Camera: rustige easing, geen snelle draaiingen (> 90°/s) in video; eindig op een leesbaar logo-frame (≥ 1 s stil).
- Web: modellen ≤ 2–5 MB (Draco/Meshopt-compressie), `pixelRatio ≤ 2`, pauzeer als niet zichtbaar, fallback-afbeelding, `prefers-reduced-motion` = geen auto-rotatie.
- Controleer frames (`studio.py thumbnail`) en voor web: `website-animator/scripts/check-motion.mjs` en `ui-review`.

## Voorbeelden
- "Maak mijn logo 3D voor een intro" → `logo3d` met eigen SVG → render 16:9 + `--alpha` voor montage.
- "Draaiende sneaker voor Instagram" → GLB laden → 9:16 render → `social-video` safezones.
- "Productviewer op mijn webshop" → `product-viewer` → in de site → ui-review (LCP!).

## Installatievereisten
Node ≥ 20, FFmpeg, Playwright/Chromium. GPU optioneel: zonder GPU rendert Chromium met SwiftShader (correct, langzamer; 4K kan lang duren).

## Foutdetectie
- Zwart beeld → geen licht of camera binnen het object; check `camera.position` en lichten.
- Logo plat/kapot → SVG-paden niet gesloten of met strokes i.p.v. fills; converteer strokes naar paden.
- WARN "software WebGL" in check-motion → op echte apparaten sneller; houd polycount laag.
- Texturen ontbreken in render → wacht via `window.__ready` tot `loadAsync` klaar is.

## Testprocedure
`bash ~/.claude/skills/3d-animation/tests/test.sh`: rendert het 3D-logo (MP4, niet leeg, juiste resolutie) en een transparante MOV met alfakanaal.

## Beveiliging
Alles lokaal. 3D-modellen van derden alleen met passende licentie (bijv. CC-BY met naamsvermelding, CC0); geen merkmodellen zonder toestemming.

## Onderhoud & updates
three is vastgepind (0.187.0); updates via `skill-manager check-updates`, let op breaking changes in de three.js-releasenotes. Documentatie: threejs.org/docs, threejs.org/examples, glTF (khronos.org/gltf).
