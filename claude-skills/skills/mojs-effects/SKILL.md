---
name: mojs-effects
description: Bewegende vormen, deeltjes (bursts, confetti, sparks), ringen, sterren en motion-effecten met mo.js - voor accenten in video's (impact, succes, klik, onthulling) en interactieve web-effecten (like-knop, celebratie). Ook als transparante overlay. Use for mo.js shapes, bursts, particles and visual effects.
---

# mo.js-effecten

`@mojs/core` 1.7.1 (MIT). Sjabloon `templates/effects/`: een ring-shockwave, een kleurrijke burst (cirkels, polygonen,
rechthoeken), lijn-sparks, een elastische ster en een label. `window.__seek` zet de timeline via `setProgress()`,
zodat het frame-exact rendert.

## Snel starten
```bash
cp -r ~/.claude/skills/mojs-effects/templates/effects ./fx && cd fx && npm install
R=~/.claude/skills/hyperframes-video/scripts/render-html.mjs
node $R --input index.html --out out/fx.mp4
node $R --input index.html --query transparent=1 --alpha --out out/fx-overlay.mov   # overlay (ProRes 4444)
```
Overlay over een video: `ffmpeg -i video.mp4 -i fx-overlay.mov -filter_complex "[0][1]overlay" -c:a copy uit.mp4`.

## Bouwstenen
- `new mojs.Shape({ shape: "circle|rect|polygon|cross|zigzag|curve", radius: {0: 200}, ... })`
- `new mojs.Burst({ radius: {0: 300}, count: 14, children: { shape, fill: [kleuren], delay: "stagger(0, 20)" } })`
- `new mojs.Timeline().add(a, b, c)`. Voor renderen: `window.__seek = t => tl.setProgress(t*1000/totaal)`.
- Schaal alle maten met `S = min(W,H)/1080`, zodat het effect in elk formaat goed oogt.
- Berekende objectsleutels: `{ [40 * S]: 0 }` (niet `{ 40 * S: 0 }`).

## Foutafhandeling
- `Cannot read properties of null (reading 'appendChild')`: mo.js is in `<head>` geladen. Laad het onderaan in `<body>`.
- Effect niet zichtbaar in de render: gebruik `__seek` met `setProgress` (de interne tweener volgt de virtuele klok niet altijd).

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- FFmpeg met libass
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/mojs-effects/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- mo.js is MIT; effecten alleen lokaal renderen.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- @mojs/core wordt weinig bijgewerkt; controleer compatibiliteit met nieuwe browsers via de test.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- mojs.github.io
- github.com/mojs/mojs
