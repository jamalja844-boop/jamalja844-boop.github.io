---
name: clean-software-verbeteren
description: "Verbeter bestaande software van Clean Schoonmaakbedrijf, zoals de Clean Connect-app, klantenportaal, medewerkersportaal, planning, urenregistratie en CRM, zonder werkende functies te breken. Gebruik bij: verbeter mijn app of portaal, voeg een functie toe aan mijn software, maak dit scherm professioneler."
---

# Bestaande software van Clean verbeteren

## Eerst begrijpen
1. Lees README, CLAUDE.md, projectstructuur, afhankelijkheden en recente commits.
2. Start het project en doorloop de bestaande functie. Leg vast wat nu werkt.
3. Bestaat er al een passende projectskill, zoals `clean-app-developer` of `clean-ai-belassistent`, volg die dan ook.

## Wijzigen
1. Beschrijf de wijziging in enkele regels: doel, betrokken schermen, gegevens en risico.
2. Werk in een aparte branch en in kleine stappen. Hergebruik bestaande componenten.
3. Verwijder geen functies, instellingen of gegevens. Databasewijzigingen zijn omkeerbaar en hebben een back-up.
4. Ontwerp: rustig, premium en consistent met de huisstijl. Goed op telefoon, tablet en computer, met zichtbare laad-, leeg- en foutmeldingen.

## Rechten en privacy: altijd controleren
- Een medewerker ziet alleen eigen uren, planning en toegewezen klanten. Een klant ziet alleen eigen locaties en documenten.
- Controleer dit op de server of met databaseregels, niet alleen in het scherm. Test door als medewerker A gegevens van medewerker B op te vragen; dat moet worden geweigerd.
- GPS alleen op het moment van in- en uitklokken en alleen met duidelijke uitleg.
- Geen sleutels in app- of browsercode.

## Testen
Bestaande tests, een nieuwe test voor de wijziging, plus handmatig als beheerder, medewerker en klant. Controleer offline of slechte verbinding bij de app. Gebruik testgegevens; verstuur geen echte meldingen.

## Oplevering
Wat is aangepast, wat is getest met resultaat, wat nog moet gebeuren en hoe je teruggaat. Publiceren of in de App Store en Play Store zetten alleen na akkoord.

## Voorbeelden
- "Verbeter het urenscherm in de medewerkersapp."
- "Controleer of medewerkers elkaars gegevens niet kunnen zien."
