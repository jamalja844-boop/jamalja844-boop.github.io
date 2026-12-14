---
name: roughjs-animation
description: Handgetekende illustraties en geanimeerde schetsen met Rough.js - whiteboard-/sketch-stijl uitlegvideo's, diagrammen die zichzelf 'tekenen', handgeschreven labels, schetsmatige grafieken en speelse websitedecoraties. Use for hand-drawn / sketchy animated illustrations.
---

# Rough.js-animatie

Sjabloon `templates/sketch/` (roughjs 4.6.6): een stappenplan (Idee → Ontwerp → Lancering) dat zichzelf tekent.
Elk Rough.js-pad krijgt een `stroke-dashoffset`-animatie via de Web Animations API, en labels verschijnen erna.
De renderer zet alle WAAPI-animaties per frame exact (`document.getAnimations()`).

## Snel starten
```bash
cp -r ~/.claude/skills/roughjs-animation/templates/sketch ./schets && cd schets && npm install
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --out out/schets.mp4
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --aspect 1:1 --out out/schets-1x1.mp4
```

## Richtlijnen
- `rough.svg(svg, { options: { seed: 7 } })`: een vaste `seed` zorgt dat de schets bij elke render identiek is.
- Vulstijlen: `hachure`, `cross-hatch`, `zigzag`, `solid`, `dots`. Stel `roughness` in op 1-2 voor natuurlijk, 3 voor ruw.
- Tekenvolgorde = volgorde van `delay`. Houd de tekenduur per pad tussen 250 en 900 ms.
- Handschriftfont: gebruik een lokaal geïnstalleerd font (bijv. "Patrick Hand", OFL) met fallback `cursive`.
- Voor websites: start dezelfde animatie bij `IntersectionObserver` en sla haar over bij `prefers-reduced-motion`.

## Foutafhandeling
- Niets zichtbaar: controleer of `npm install` is uitgevoerd (de import uit `node_modules/roughjs`).
- Paden tekenen tegelijk: `delay` loopt niet op. Kijk naar de `delay += dur * 0.35`-logica.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- FFmpeg met libass
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/roughjs-animation/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Alles lokaal; handgeschreven fonts alleen met licentie die embedden toestaat.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- roughjs is vastgepind in het sjabloon; update via `npm i -E roughjs@<versie>`.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- roughjs.com
- github.com/rough-stuff/rough
