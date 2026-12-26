---
name: playwright-browserautomatisering
description: "Bedien een echte browser via de Playwright MCP-server: paginas openen, klikken, invullen, schermafbeeldingen maken en gegevens uit webapplicaties halen. Gebruik bij: open deze site, doorloop deze stappen, maak screenshots, haal gegevens op die alleen na klikken zichtbaar zijn."
---

# Browserautomatisering met Playwright

## Voorwaarden
Plugin `playwright` is ingeschakeld. De tools heten `mcp__plugin_playwright_playwright__browser_*`. Chrome is de standaardbrowser; de installer kiest Edge als Chrome ontbreekt.

## Werkwijze
1. `browser_navigate` naar de pagina en daarna `browser_snapshot`. Gebruik de verwijzingen uit de snapshot, geen gegokte CSS-selectors.
2. Voer een handeling tegelijk uit en controleer het gevolg met een nieuwe snapshot of `browser_wait_for`.
3. Kijk bij problemen in `browser_console_messages` en `browser_network_requests`.
4. Gebruik `browser_take_screenshot` als bewijs voor de gebruiker, niet om elementen te zoeken.
5. Sluit af met `browser_close`.

## Inloggen
Laat de gebruiker zelf inloggen in het geopende browservenster en ga daarna verder. Vraag nooit om wachtwoorden of codes en zet ze niet in scripts of logboeken.

## Altijd eerst bevestigen
Versturen, betalen, bestellen, verwijderen, publiceren, uitnodigen of instellingen opslaan. Toon eerst exact wat er gaat gebeuren en wacht op akkoord. Voor formulieren van Clean: gebruik `clean-offerteformulier-test`, die verstuurt niets.

## Herhaalbaar maken
Komt een taak vaker voor, schrijf dan een Playwright-script met tests in plaats van dezelfde klikken te herhalen.

## Voorbeelden
- "Open mijn website op telefoonformaat en maak screenshots van de homepage en contactpagina."
- "Log samen met mij in op het portaal en zet de facturen van deze maand in een tabel."
