---
name: clean-website-controle
description: "Controleer en verbeter de website van Clean Schoonmaakbedrijf (cleanschoonmaakbedrijf.nl): fouten, snelheid, mobiel, teksten, toegankelijkheid en techniek, met een geprioriteerde verbeterlijst. Gebruik bij: controleer mijn website, wat kan beter aan mijn site, maandelijkse websitecheck."
---

# Website van Clean controleren en verbeteren

Lees eerst de feiten en vaste regels in `${CLAUDE_SKILL_DIR}/references/bedrijf-en-website.md`.

## Controle (wijzigt niets)
1. Technische controle van de hele site:
```bash
node "${CLAUDE_SKILL_DIR}/../website-testen/scripts/site-check.mjs" https://cleanschoonmaakbedrijf.nl --max 80 --json clean-website.json
```
2. Bekijk in de browser op 390, 768 en 1366 pixels breed: homepage, /diensten/kantoorschoonmaak/, /schoonmaakbedrijf-zeist/, /schoonmaakbedrijf-offerte/ en /contact/.
3. Test de formulieren met de Skill `clean-offerteformulier-test`.
4. Controleer of telefoon, e-mail, adres en openingstijden overal gelijk zijn.
5. Beoordeel teksten: juist Nederlands, geen restanten van demo-inhoud, duidelijke actie per pagina.

## Verbeteren
1. Toon de verbeterlijst: ernst, pagina, probleem, voorgestelde oplossing, moeite.
2. Lever kant-en-klare teksten, metadata of code.
3. Vraag akkoord per wijziging of groep wijzigingen. Maak eerst een back-up en werk op staging als die er is.
4. Leeg na een wijziging de cache, controleer opnieuw en vergelijk met het vorige rapport.

## Let op
- Meld een probleem pas na eigen controle; het script kan zich vergissen bij dynamische onderdelen.
- Productpagina's van de webshop hebben lagere prioriteit dan diensten, plaatsen en offerte.

## Voorbeelden
- "Doe de maandelijkse controle van mijn website."
- "Controleer mijn website en maak direct betere titels voor de pagina's die te lang zijn."
