---
name: software-foutopsporing
description: "Zoek de oorzaak van een softwarefout stap voor stap en los die op met een test. Gebruik bij: het werkt niet, foutmelding, crash, traag, werkt lokaal maar niet online, sinds de laatste update kapot. Niet voor nieuwe functies (gebruik daarvoor feature-dev)."
---

# Softwareontwikkeling en foutopsporing

## Regel
Geen oplossing zonder aangetoonde oorzaak. Verander een ding tegelijk.

## Werkwijze
1. **Vastleggen.** Exacte melding, stappen, verwachting, omgeving en sinds wanneer.
2. **Nabootsen.** Maak de fout herhaalbaar, bij voorkeur als falende test. Lukt dat niet, voeg dan gerichte logging toe.
3. **Inperken.** Lees de eerste relevante regel in de stacktrace. Bekijk `git log` en `git diff` rond het moment dat het misging; gebruik `git bisect` als er een goede versie bekend is.
4. **Hypothese.** Noem de vermoedelijke oorzaak en wat je zou zien als die klopt. Controleer dat voordat je code wijzigt.
5. **Oplossen.** Kleinste wijziging bij de oorzaak, niet bij het symptoom. Volg de stijl van het project.
6. **Bewijzen.** De falende test slaagt, bestaande tests slagen en het oorspronkelijke scenario werkt.
7. **Zoek broers.** Komt hetzelfde patroon elders voor? Meld of herstel het.

Na drie mislukte pogingen: stop, zet op een rij wat uitgesloten is en heroverweeg de aanname.

## Veel voorkomende oorzaken
- Werkt lokaal wel, online niet: omgevingsvariabelen, hoofdletters in bestandsnamen, versie van Node of PHP, cache, rechten.
- Alleen bij sommige gebruikers: rol, taal, tijdzone, lege of oude gegevens.
- Soms wel en soms niet: volgorde van asynchrone taken, time-outs, dubbele verzoeken.
- WordPress: pluginconflict, cache, verlopen nonce. Test op staging.

## Veilig werken
- Maak een branch en voer geen test uit op productiegegevens.
- Schakel geen tests of beveiliging uit om een fout te verbergen.
- Vraag toestemming voor migraties, verwijderen en publiceren.

## Resultaat
Oorzaak in gewone taal, wat is gewijzigd (bestand en regel), testresultaat en eventueel restrisico.

## Voorbeelden
- "De app crasht bij uitklokken, zoek de oorzaak en los het op."
- "Sinds gisteren geeft het portaal een 500-fout."
