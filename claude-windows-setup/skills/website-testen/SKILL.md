---
name: website-testen
description: "Test een website automatisch en alleen-lezen: bereikbaarheid, SEO-basis, kapotte links, dubbele titels, afbeeldingen zonder alt, structured data, mobiele weergave en JavaScript-fouten. Gebruik bij: test mijn website, controleer de site na een wijziging, zoek fouten. Voor lokale apps in ontwikkeling: webapp-testing."
---

# Website automatisch testen

## Stap 1: snelle controle van de hele site
```bash
node "${CLAUDE_SKILL_DIR}/scripts/site-check.mjs" https://www.voorbeeld.nl --max 60 --json rapport.json
```
Het script verstuurt niets en wijzigt niets. Het leest robots.txt en de sitemap, controleert elke pagina en test interne links. Opties: `--max` (aantal pagina's), `--geen-links` (sneller), `--zelftest` (werkt het script zelf).

## Stap 2: controle in de browser
Neem de homepage, een dienstenpagina, een formulierpagina en een pagina met problemen uit stap 1. Gebruik de Playwright-tools:
1. `browser_resize` naar 390x844, 768x1024 en 1366x900. Let op horizontaal scrollen, overlappende onderdelen en te kleine knoppen.
2. Horizontaal scrollen meten: `browser_evaluate` met `() => document.documentElement.scrollWidth - innerWidth` (moet 0 zijn).
3. `browser_console_messages` voor JavaScript-fouten.
4. Menu, cookiemelding, telefoonlink en belangrijkste knoppen. Verstuur geen formulieren.

## Stap 3: beoordelen
- Controleer een melding met ernst hoog altijd handmatig voordat je hem rapporteert.
- Een langzame reactie telt pas als die herhaald optreedt. Verwijs voor echte laadtijden naar PageSpeed Insights.

## Resultaat
Korte conclusie, tabel (ernst, probleem, pagina, oplossing) en de drie eerste acties. Zeg expliciet wat niet is getest.

## Na een wijziging
Bewaar `rapport.json` van voor de wijziging en vergelijk met een nieuwe controle.

## Voorbeelden
- "Test mijn website en geef de belangrijkste problemen."
- "Ik heb een plugin bijgewerkt, controleer of alles nog werkt."
