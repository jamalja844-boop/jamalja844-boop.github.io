---
name: website-designer
description: Hoogwaardige UI/UX-ontwerpen voor websites - visuele richting, huisstijl/design tokens (kleur, typografie, spacing, radius, schaduw), typografische schaal, responsive layouts en grids, componentontwerp en toegankelijk kleurgebruik (WCAG-contrast). Gebruik vóór het bouwen van een website of bij een redesign, of wanneer een huisstijl naar code vertaald moet worden. Use for website UI/UX design, design systems and brand tokens.
---

# Website Designer

Levert de ontwerpbeslissingen die `website-developer` en `website-animator` uitvoeren.

## Werkwijze
1. **Brief** invullen met `templates/design-brief.md`: doel, doelgroep, toon, merkwaarden, concurrenten, primaire CTA, content, talen (let op RTL voor Arabisch).
2. **Richting** kiezen: één duidelijk concept (bijv. "editorial donker met warm accent"). Vermijd generieke templates: maak één opvallend element (typografie, kleur of beweging) tot signatuur.
3. **Tokens** vastleggen in `templates/design-tokens.css` (CSS custom properties, ook bruikbaar als Tailwind v4 `@theme`).
4. **Contrast controleren**: `node ~/.claude/skills/website-designer/scripts/contrast.mjs "#0e0f14" "#f4f1ea" "#ff7a45"`. Alle tekst-/achtergrondparen moeten minimaal AA halen (4.5:1 normaal, 3:1 groot/UI).
5. **Typografische schaal**: `node ~/.claude/skills/website-designer/scripts/type-scale.mjs --base 18 --ratio 1.25` geeft een vloeiende `clamp()`-schaal.
6. **Layout**: mobile-first, met een container van max ~72rem, 12-koloms grid op desktop, en spacing in een 4/8-px-ritme.
7. **Overdracht**: tokens + componentlijst + motion-principes (zie `templates/component-checklist.md`).

## Ontwerpprincipes
- Hiërarchie: één H1 per pagina, en per sectie één duidelijke boodschap en één CTA.
- Leesbaarheid: 16-20 px body, regellengte 60-75 tekens, line-height 1.5-1.7.
- Kleur: één accent voor actie, neutrale basis, en geen informatie alleen via kleur.
- Beweging ondersteunt de inhoud (oriëntatie, feedback, focus). Altijd een `prefers-reduced-motion`-variant.
- Toegankelijk: zichtbare focus, touch-targets ≥ 44x44 px, labels bij velden, alt-teksten.
- Fonts: maximaal 2 families, zelf hosten (woff2, `font-display: swap`), met subsets voor Arabisch/Turks/Pools. Arabisch: `dir="rtl"` en logische CSS-eigenschappen (`margin-inline-start`).

## Foutafhandeling
- `contrast.mjs` meldt FAIL (exitcode 1): maak de tekst donkerder of lichter, of gebruik het accent alleen voor grote tekst en vlakken.
- Een huisstijl zonder digitale kleuren: leid ze af (HEX), test het contrast en documenteer de afwijkingen.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/website-designer/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Fonts alleen met webfont-licentie (bijv. Google Fonts/OFL) en bij voorkeur zelf gehost (privacy, geen externe requests).
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- Tokens in `templates/design-tokens.css`; controleer na wijzigingen het contrast met `scripts/contrast.mjs`.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- w3.org/TR/WCAG21
- web.dev/learn/design
- tailwindcss.com/docs/theme
- officiële skill `unslop-anything`
