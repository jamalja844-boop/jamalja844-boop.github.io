---
name: website-animator
description: Interactieve websites met scrollanimaties (GSAP ScrollTrigger), horizontaal scrollende secties, pinning, parallax, geanimeerde afbeeldingen, 3D-elementen (Three.js product-viewer), micro-interacties en vloeiende overgangen - performant en met prefers-reduced-motion. Use for adding scroll-driven animation, parallax, 3D and transitions to websites.
---

# Website Animator

Sjablonen:
- `templates/scroll-story/`: hero-reveal, gepinde horizontale galerij, parallax-afbeeldingen, tellers en voortgangsbalk
- `templates/product-viewer/`: interactieve Three.js-viewer (slepen, knoppen, toetsenbord), lazy geladen

Controle: `scripts/check-motion.mjs` scrolt de pagina in Playwright, meet lange taken en layout shifts, controleert
JS-fouten en test **reduced motion** (inhoud moet zichtbaar zijn zonder animatie).

## Snel starten
```bash
cp -r ~/.claude/skills/website-animator/templates/scroll-story ./story && cd story && npm install
node ~/.claude/skills/website-animator/scripts/check-motion.mjs --dir .      # serveert en test zelf
python3 -m http.server 5000                                                   # handmatig bekijken
```
In een Vite/Next-project: importeer `gsap`, `gsap/ScrollTrigger` en `three` als npm-modules (zie `website-developer/templates/vite-site/src/components/`).

## Regels voor performante animatie
- Animeer alleen `transform`, `opacity`, `clip-path` en `filter` (spaarzaam). Gebruik nooit `top/left/width/height`.
- Gebruik `will-change` alleen tijdens de animatie. Animeer geen honderden elementen tegelijk.
- 3D: lazy `import()` na `IntersectionObserver`, `pixelRatio ≤ 1.75`, en pauzeer bij `document.hidden` of buiten beeld.
- Inhoud is standaard **zichtbaar**: JS voegt de begin-state toe (`gsap.from`). Faalt JS, dan blijft alles leesbaar.
- `prefers-reduced-motion: reduce`: geen parallax, geen scrub, geen autoplay. Hooguit korte fades.
- Toetsenbord: interactieve 3D-elementen zijn focusbaar en hebben bediening en een beschrijving (`aria-label`).
- Scroll-jacking vermijden: gebruik native scroll en verberg secties niet achter lange pins (max ~150-200% viewport).

## Foutafhandeling
- ScrollTrigger-markers verschoven: `ScrollTrigger.refresh()` na het laden van fonts en afbeeldingen.
- Haperingen: check-motion meldt lange taken (> 50 ms). Verminder schaduwen/blur en gebruik kleinere textures.
- Witte flits bij 3D: canvas `alpha: true` en de achtergrond in CSS.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/website-animator/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Geen scripts van derden (CDN) zonder SRI; respecteer `prefers-reduced-motion` altijd.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- Versies van gsap/three per project vastpinnen; `scripts/check-motion.mjs` na elke update.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- gsap.com/docs/v3/Plugins/ScrollTrigger
- threejs.org/docs
- web.dev/articles/cls
- developer.mozilla.org/docs/Web/CSS/@media/prefers-reduced-motion
