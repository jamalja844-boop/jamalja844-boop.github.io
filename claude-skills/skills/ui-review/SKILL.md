---
name: ui-review
description: Volledige UI/UX-review van een website of web-app in echte browsers - screenshots op mobiel, tablet en desktop, Unslop Anything-detectie van generiek/AI-ogend ontwerp, WCAG 2.1 AA (axe), contrast, tikdoelen, tekstgrootte, horizontale scroll, prefers-reduced-motion, SEO en prestaties (LCP/CLS) - met een rapport en concrete verbeterpunten. Gebruik na elke ontwerp- of bouwstap, vóór oplevering, of wanneer iemand vraagt een site/app te reviewen, controleren of "minder AI-achtig" te maken. Use for UI review, design QA, visual QC and accessibility checks of websites and web apps.
---

# UI-review

Eén commando dat een gebouwde site of draaiende dev-server bekijkt zoals een gebruiker dat doet, en de broncode laat
scannen door de officiële **Unslop Anything**-detector. Er wordt niets gepubliceerd of naar buiten gestuurd.

## Gebruik
```bash
R=~/.claude/skills/ui-review/scripts/review.mjs
node $R --dir dist --src . --out ui-review/                 # gebouwde site (wordt lokaal geserveerd)
node $R --url http://localhost:5173/ --src src --out ui-review/   # draaiende dev-server
node $R --dir dist --src app --platform mobile              # Unslop met mobiele regels (PWA/React Native-web)
# opties: --skip-audit  --skip-unslop
```
Uitvoer: `ui-review/REVIEW.md` (tabel met ✔/!/✘), `review.json`, `unslop.json`, `audit.json` en `shots/`:
`mobiel|tablet|desktop-vouw.png`, `…-volledig.png` (na doorscrollen, dus met scroll-animaties in eindstand) en `reduced-motion.png`.

## Werkwijze (verplicht)
1. Bouw eerst (`npm run build`) of start de dev-server.
2. Draai `review.mjs`. Exitcode 0 = GOEDGEKEURD, 1 = AFGEKEURD.
3. **Bekijk de screenshots zelf** met de Read-tool (minstens `mobiel-volledig.png` en `desktop-vouw.png`). Automatische checks zien
   geen lelijke uitlijning, rare afsnijdingen of slechte hiërarchie.
4. Voor ontwerpkritiek en verbeteringen: gebruik de officiële skill **unslop-anything** (`review` / `treat` / `style`).
   Die skill beschrijft per regel hoe je het oplost. Contrast oplossen: `website-designer/scripts/contrast.mjs`.
5. Los FAIL-punten op, bespreek WARN-punten met de gebruiker en draai de review opnieuw tot hij slaagt.

## Wat er gecontroleerd wordt
| Onderdeel | Hoe | FAIL / WARN |
|---|---|---|
| Generiek/AI-ogend ontwerp | Unslop Anything `detect.js` (o.a. paarse gradients, Inter als standaard, decoratieve nummering, hover-scale, template-interpunctie) | critical/noticeable = FAIL, minor = WARN |
| Toegankelijkheid | axe-core WCAG 2.1 A/AA, alt-teksten, labels, contrast | FAIL |
| Tikdoelen | interactieve elementen < 44×44 px op mobiel/tablet | WARN |
| Tekst | tekst kleiner dan 12 px | WARN |
| Layout | horizontale scroll per viewport | FAIL |
| Beweging | lange/oneindige animaties die doorlopen bij `prefers-reduced-motion: reduce` | WARN |
| Robuustheid | JavaScript-fouten per viewport | FAIL |
| SEO / prestaties / veiligheid | `website-developer/scripts/audit.mjs` (title, description, h1, OG, LCP, CLS, CSP, geen geheimen) | FAIL |

## Installatievereisten
- Node.js ≥ 20, Playwright + Chromium (`install.sh` zet ze in `~/.claude/studio`; of `npm i -D playwright && npx playwright install chromium`).
- Skills: `unslop-anything` (officieel, MIT) en `website-developer` (audit). Ontbreken ze, dan meldt de review een WARN in plaats van te crashen.
- Eigen Chromium: `CHROMIUM_PATH=/pad/naar/chrome`.

## Voorbeelden
- "Review mijn landingspagina" → `npm run build && node $R --dir dist --src . --out ui-review` → screenshots bekijken → verbeterlijst.
- "Maak dit minder AI-achtig" → review → unslop-anything `treat` → opnieuw bouwen → review tot GOEDGEKEURD.
- Webshop/dashboards: draai met `--url` tegen de dev-server zodat ingelogde/dynamische routes werken (log zelf in; deel nooit wachtwoorden met Claude).

## Foutdetectie
- `index.html niet gevonden` → eerst bouwen, of `--url` gebruiken.
- `Playwright niet gevonden` → `./install.sh` of `npm i -D playwright`.
- Audit-timeout → de pagina laadt een externe bron die niet bereikbaar is; controleer netwerkverzoeken of gebruik `--skip-audit` en meld het.
- Unslop `detector gaf een fout` → `node ~/.claude/skills/unslop-anything/scripts/detect.js <pad> --platform web` handmatig draaien.

## Testprocedure
`bash ~/.claude/skills/ui-review/tests/test.sh` maakt een goede en een bewust slechte testpagina en controleert dat de
review de goede goedkeurt en de slechte afkeurt (contrast, alt, horizontale scroll).

## Beveiliging
- Draait alleen lokaal (127.0.0.1); er wordt niets geüpload. Screenshots kunnen persoonlijke gegevens tonen: deel ze niet zonder toestemming.
- Test geen sites van derden zonder toestemming van de eigenaar.
- Log niet in met echte productie-accounts; gebruik testaccounts.

## Onderhoud & updates
- Updates van Unslop Anything en Playwright via `skill-manager` (`manage.py check-updates`, daarna `update … --confirm` na toestemming).
- Officiële documentatie: Unslop Anything (github.com/erkamyaman/unslop-anything), Playwright (playwright.dev), axe-core (github.com/dequelabs/axe-core), WCAG 2.1 (w3.org/TR/WCAG21).
