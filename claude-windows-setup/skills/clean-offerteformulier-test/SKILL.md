---
name: clean-offerteformulier-test
description: "Test het offerteformulier en contactformulier van Clean Schoonmaakbedrijf zonder echte aanvragen te versturen: alle stappen, verplichte velden, foutmeldingen, mobiel en verzendknop. Gebruik bij: werkt mijn offerteformulier, test het contactformulier, ik krijg geen aanvragen binnen."
---

# Offerteformulier testen zonder te versturen

## Uitvoeren
```bash
node "${CLAUDE_SKILL_DIR}/scripts/test-formulier.mjs" --map formuliertest
node "${CLAUDE_SKILL_DIR}/scripts/test-formulier.mjs" --mobiel --map formuliertest
node "${CLAUDE_SKILL_DIR}/scripts/test-formulier.mjs" https://cleanschoonmaakbedrijf.nl/contact/ --map formuliertest/contact
```
Zonder adres test het script de offertepagina. Opties: `--zichtbaar` (kijk mee), `--formulier "css"` (ander formulier), `--json bestand`, `--zelftest` (bewijst op een lokale server dat er niets aankomt).

## Waarom dit veilig is
Voor het invullen gaat het netwerk van de testbrowser volledig op slot. De verzendpoging wordt onderschept en afgebroken. Meetdiensten worden vanaf het begin geblokkeerd, zodat statistieken schoon blijven. Het rapport bevat de regel "Er is niets verstuurd".

**Test formulieren van Clean niet met de Playwright MCP-tools of een gewone browser**: die versturen wel echt.

## Beoordelen
1. Alle regels OK: de voorkant werkt. Bekijk ook de schermafbeeldingen.
2. "Geen verzendpoging": lees de meldingen, kijk naar JavaScript-fouten en herhaal een keer met `--zichtbaar`.
3. Afgebroken op een stap: de wizard is waarschijnlijk aangepast. Werk het script bij op basis van de nieuwe pagina.

## Wat deze test niet bewijst
Of de server de aanvraag verwerkt en of de e-mail aankomt. Klaagt de gebruiker over gemiste aanvragen terwijl deze test slaagt, controleer dan in deze volgorde: WPForms-inzendingen in WordPress, meldingsadres in WPForms, SMTP-instellingen en logboek, spammap, SPF/DKIM/DMARC. Een echte testaanvraag alleen na uitdrukkelijk akkoord, met "TEST" in de naam.

## Voorbeelden
- "Test mijn offerteformulier op telefoon en computer."
- "Ik krijg minder aanvragen, controleer of het formulier nog werkt."
