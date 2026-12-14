---
name: motion-canvas
description: Motion graphics, geanimeerde presentaties en uitlegvideo's met Motion Canvas (TypeScript, generator-gebaseerde animaties, MIT). Gebruik voor explainer-video's, stap-voor-stap-uitleg, diagrammen die opbouwen, code-animaties en presentatie-achtige video's met precieze timing. Use for Motion Canvas explainer / motion graphics videos.
---

# Motion Canvas

Sjabloon `templates/explainer/` (Motion Canvas 3.17.2 + Vite 5): titel → drie stappen met pijlen → staafdiagram → conclusie.
`scripts/render.mjs` rendert **headless**: het start Vite, opent de editor in Playwright, klikt op Render
(exporter "Video (FFmpeg)", ingesteld in `src/project.meta`) en wacht op `output/project.mp4`.

## Snel starten
```bash
cp -r ~/.claude/skills/motion-canvas/templates/explainer ./uitleg && cd uitleg
npm install
npm start                      # editor op http://localhost:9000 (live preview, tijdlijn)
node ~/.claude/skills/motion-canvas/scripts/render.mjs --project . --out output/uitleg.mp4
```
Formaat: in `src/project.meta` → `shared.size` (1920x1080, 1080x1920, 1080x1080; 4K via `rendering.resolutionScale: 2`).

## Schrijfwijze
- Scènes in `src/scenes/*.tsx` met `makeScene2D(function* (view) { ... })`.
- Gebruik `createRef`/`createRefArray`, en `yield* all(...)`, `sequence(...)`, `chain(...)`, `waitFor(...)`.
- Gebruik layout (`<Layout layout direction="row" gap>`) in plaats van handmatige coördinaten waar mogelijk.
- Teksten kort houden. Gebruik `Txt` met `fontFamily` van een geïnstalleerd font.
- Audio: zet `audio: './vo.wav'` in `makeProject` (of mix achteraf met `ffmpeg-studio mix`).

## Foutafhandeling
- `render niet afgerond`: controleer de paginafouten in de melding; open `npm start` en bekijk de console.
- De FFmpeg-exporter gebruikt `@ffmpeg-installer/ffmpeg`. Faalt die, kies dan in `project.meta` de exporter "Image sequence" en zet de beelden om met `ffmpeg -framerate 30 -i output/project/%06d.png -pix_fmt yuv420p uit.mp4`.
- Vite 6+ wordt niet ondersteund door de plugin (peer: Vite 4/5). Houd `vite@5.4.21`.

Zie `README.md` en `tests/test.sh`.
