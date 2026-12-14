---
name: animejs-motion
description: Animaties van teksten, logo's, SVG (lijn tekenen, morph), en interface-elementen met Anime.js v5 - logo-reveals, tekst die per letter verschijnt, knoppen/chips/kaarten die stuiteren, micro-interacties en UI-demo's voor video of web. Use for Anime.js animations of text, SVG logos and UI elements.
---

# Anime.js Motion

Anime.js **5.0.1** (MIT). Modulaire API (vanaf v4): `import { animate, createTimeline, stagger, svg, splitText } from "animejs"`.
Sjabloon `templates/logo-text/`: een SVG-logo tekent zichzelf (`svg.createDrawable`), de merknaam verschijnt per letter
(`splitText`) en UI-chips poppen en stuiteren.

## Snel starten
```bash
cp -r ~/.claude/skills/animejs-motion/templates/logo-text ./logo && cd logo && npm install
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --out out/logo.mp4
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --aspect 1:1 --alpha --query transparent=1 --out out/logo.mov
```

## API-spiekbrief (v5)
```js
const tl = createTimeline({ autoplay: false, defaults: { ease: "outExpo" } });
tl.add(svg.createDrawable("path"), { draw: ["0 0", "0 1"], duration: 1400 }, 0)   // lijn tekenen
  .add(splitText(".titel", { chars: true }).chars, { y: ["110%", "0%"], delay: stagger(35) }, 800)
  .add(".knop", { scale: [0, 1], ease: "outBack(2)" }, "+=200");
window.__duration = 5; window.__seek = (t) => tl.seek(t * 1000);   // ms!
```
- Tijden zijn in **milliseconden** (GSAP gebruikt seconden).
- Morph: `svg.morphTo(doelPad)`. Motion path: `svg.createMotionPath(pad)`.
- Web: `onScroll({ target, sync: true })` voor scroll-gekoppelde animatie, en houd rekening met `prefers-reduced-motion`.

## Foutafhandeling
- `animate is not a function`: je gebruikt v3-syntax (`anime({...})`). Herschrijf naar de modulaire API.
- Een SVG-tekening werkt niet: het element moet een `stroke` hebben en `fill: none` voor de tekenfase.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- FFmpeg met libass
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/animejs-motion/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Anime.js is MIT; SVG-logo's van klanten alleen met toestemming gebruiken.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- v5-API wijkt af van v3; houd het sjabloon op v5 en test na updates.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- animejs.com/documentation
- github.com/juliangarnier/anime
