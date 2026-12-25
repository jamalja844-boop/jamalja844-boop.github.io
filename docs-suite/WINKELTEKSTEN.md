# Voorbereiding Google Play en App Store

**Advies:** deze apps zijn alleen voor uw eigen medewerkers. Zet ze niet openbaar in de winkel, maar kies bij Google voor een interne test of
privé-app en bij Apple voor TestFlight of een niet-vermelde app. Dat past beter bij bedrijfsapps. Er is niets gepubliceerd.

## Gegevens voor elke app

| Veld | Invullen |
|---|---|
| Ontwikkelaar | Clean Schoonmaakbedrijf B.V., Laan van Vollenhove 2081, 3706 GS Zeist |
| Contact | info@cleanschoonmaakbedrijf.nl · 030-2378037 |
| Ondersteuningssite | www.cleanschoonmaakbedrijf.nl |
| Categorie | Zakelijk |
| Taal | Nederlands |
| Prijs | gratis, geen aankopen en geen advertenties |
| Privacyverklaring | openbaar webadres nodig; plaats de goedgekeurde tekst op uw website |
| Account verwijderen | accounts worden door kantoor gemaakt; medewerkers vragen verwijdering aan via info@cleanschoonmaakbedrijf.nl |

## Clean Business PRO

- Bundelnaam: `nl.cleanschoonmaakbedrijf.office`
- Korte omschrijving: Planning, uren en klanten van uw schoonmaakbedrijf op één plek.
- Omschrijving: Clean Business PRO is de bedrijfsapp van Clean Schoonmaakbedrijf. Kantoor beheert planning, uren, klanten, offertes en facturen.
  Medewerkers zien hun diensten, klokken in met een QR-code en bekijken hun uren. Inloggen kan alleen met een account van kantoor.
- Rechten: camera (QR-code scannen), locatie (alleen bij in- en uitklokken).

## Clean Tijdregistratie

- Bundelnaam: `nl.cleanschoonmaakbedrijf.tijdregistratie`
- Korte omschrijving: Klok in en uit met NFC, QR-code of één druk op de knop.
- Omschrijving: Met Clean Tijdregistratie leggen medewerkers hun werktijd vast op locatie. Houd de telefoon tegen de NFC-tag, scan de QR-code of
  gebruik de knop. Vink de werklijst af, bekijk uw planning en uren en vraag verlof aan. Zonder bereik worden registraties bewaard en later verzonden.
- Rechten: NFC, camera (QR-code, werkfoto's en -video's), microfoon (alleen iPhone, voor geluid bij video's), locatie (alleen bij in- en uitklokken als kantoor dit aanzet), meldingen, trillen,
  vingerafdruk of gezichtsherkenning.

## Clean Rittenregistratie

- Bundelnaam: `nl.cleanschoonmaakbedrijf.rittenregistratie`
- Korte omschrijving: Zakelijke ritten, kilometers en bonnen eenvoudig bijhouden.
- Omschrijving: Start en stop ritten, leg kilometerstanden vast en fotografeer bonnen. Wie dat zelf aanzet, kan ritten automatisch laten herkennen
  binnen de ingestelde werktijden. In de privé-modus worden geen adressen, route of positie bewaard.
- Rechten: locatie (ook met vergrendeld scherm als de bestuurder automatisch registreren aanzet, met een zichtbare melding), beweging, Bluetooth
  (auto herkennen), camera, meldingen, starten na herstart (alleen voor een herinnering), vingerafdruk of gezichtsherkenning.
- Google vraagt voor de locatiedienst op de voorgrond een toelichting en een korte video van het gebruik. Die video kan pas op een echte telefoon worden gemaakt.

## Clean SMTP

- Bundelnaam: `nl.cleanschoonmaakbedrijf.smtp`
- Korte omschrijving: Beheer uw zakelijke e-mailverzending en nieuwsbrieven.
- Omschrijving: Bekijk verzonden berichten, beheer contacten en bereid nieuwsbrieven voor. Campagnes worden pas na goedkeuring verzonden en elke
  nieuwsbrief bevat een afmeldlink.
- Rechten: internet en vingerafdruk of gezichtsherkenning. De ongebruikte camera- en locatierechten zijn in 1.0.1 verwijderd.

## Formulier over gegevensveiligheid

| Gegevens | Business PRO | Tijdregistratie | Ritten | SMTP |
|---|---|---|---|---|
| Naam en e-mailadres | ja | ja | ja | ja |
| Telefoonnummer | ja | ja | ja | nee |
| Locatie | bij klokken | bij klokken, als dit aanstaat | tijdens ritten | nee |
| Foto's | ja | ja | ja | nee |
| Video's | nee | ja | nee | nee |
| Werkuren of ritten | ja | ja | ja | nee |
| Ziekmelding (alleen datums) | ja | ja | nee | nee |
| Financiële gegevens | ja (facturen en loon, alleen kantoor) | ja (loon, alleen kantoor) | ja (kosten) | nee |
| E-mailberichten en contacten | ja | nee | nee | ja |

Voor alle apps geldt: gegevens gaan naar uw eigen server, worden in de winkelversie versleuteld verzonden, worden niet verkocht en niet voor advertenties
gebruikt. Gekoppelde diensten die u zelf aanzet (zoals boekhouding, WhatsApp of AI) moet u in het formulier apart vermelden.

## Testaccount voor de beoordelaars

Google en Apple willen kunnen inloggen. Maak op de echte server per app een testaccount met alleen fictieve gegevens. Vul de gegevens rechtstreeks in
bij Google en Apple en zet ze niet in dit document.

## Schermafbeeldingen

De map *Winkelafbeeldingen* bevat beelden voor Android (1080 × 2160), iPhone (1290 × 2796) en iPad (2064 × 2752), met fictieve gegevens. Bij Clean Business PRO
staat nog het label "Testomgeving" in beeld; maak die opnieuw zodra de echte server draait.

## Nog nodig van u

| Wat | Waarvoor |
|---|---|
| Google Play-ontwikkelaarsaccount van het bedrijf | Android in de winkel |
| Apple Developer-account van het bedrijf | TestFlight en App Store |
| Server met https en eigen adres | alle mobiele apps |
| Ondertekeningssleutel | de AAB-bestanden zijn nog **niet ondertekend**; Google weigert ze zonder sleutel |
| Akkoord op privacyverklaring en voorwaarden | beide winkels |
