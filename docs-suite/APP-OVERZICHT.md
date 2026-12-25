# Overzicht van alle apps

Clean Schoonmaakbedrijf B.V. · 25 december 2026

## Welke apps zijn er

| App | Versie | Windows | Android | iPhone en iPad |
|---|---|---|---|---|
| **Clean Business PRO** (kantoor en medewerkersportaal) | 1.6.0 | EXE, plus aparte testversie | APK en AAB | broncode klaar, niet gebouwd |
| **Clean Tijdregistratie** (inklokken met NFC, QR en knop) | 1.3.2 | EXE | APK en AAB | broncode klaar, niet gebouwd |
| **Clean Rittenregistratie** | 1.0.1 | EXE | APK en AAB | broncode klaar, niet gebouwd |
| **Clean SMTP** (e-mail versturen) | 1.0.1 | EXE | APK en AAB | broncode klaar, niet gebouwd |

De winkelstatus van alle apps is: **niet gepubliceerd**.

## Waar vindt u de gevraagde onderdelen

| Gevraagd | Waar het zit |
|---|---|
| Medewerkers App | Clean Tijdregistratie, en het medewerkersportaal in Clean Business PRO |
| NFC Inklok App | Clean Tijdregistratie |
| Planning App | Clean Business PRO, onderdeel Personeelsplanning; medewerkers zien hun diensten in Tijdregistratie |
| Social Media Manager PRO | Clean Business PRO, onderdeel Marketing |
| AI & Integration Center PRO | Clean Business PRO, onderdelen AI-commandocentrum en Koppelingen |
| Klanten App | **Bestaat nog niet.** Er is geen klantenlogin gevonden om een app van te maken |

Voor onderdelen die al in Clean Business PRO zitten zijn geen losse apps gemaakt. Dat zou dubbele programma's opleveren.

**Let op:** inklokken kan op twee plekken: in Clean Tijdregistratie (met NFC) en in Clean Business PRO (met QR). De uren van de een komen
niet vanzelf in de ander. Kies er één voor het dagelijks werk.

## Wat is getest

| App | Automatische tests | Schermen in een echte browser |
|---|---|---|
| Clean Business PRO | 160 geslaagd | uren kiezen, 5 rapporten, Excel en PDF gelijk aan het scherm |
| Clean Tijdregistratie | 29 geslaagd | alle schermen op telefoon, tablet en computer, geen fouten |
| Clean Rittenregistratie | 57 geslaagd, plus 29 voor de telefoonlogica | alle schermen op telefoon, tablet en computer, geen fouten |
| Clean SMTP | 24 geslaagd | alle schermen op telefoon, tablet en computer, geen fouten |

Van de Android-bestanden zijn naam, versie, rechten en ondertekening gecontroleerd. De winkelversies staan alleen beveiligde verbindingen (https) toe.

## Wat is niet getest

- **NFC, gps, camera en vingerafdruk op een echte telefoon.** NFC is alleen met nagebootste scans getest en geldt dus nog niet als werkend bewezen.
- De Windows-installaties van deze versies op een echte Windows-pc.
- De iPhone- en iPad-apps: deze versies zijn niet gebouwd.
- Een server op internet met https.

## Wat er niet is, en waarom

| Onderdeel | Reden | Wat is nodig |
|---|---|---|
| Expo-builds en Expo-links | Er is geen Expo-project. De apps zijn met Capacitor gemaakt. Overzetten naar Expo betekent alle schermen opnieuw bouwen | Advies: Capacitor houden. Expo is niet nodig voor Google Play of de App Store |
| IPA voor iPhone en iPad | Kan alleen op een Mac worden gebouwd | Toestemming om de code naar GitHub te sturen; daar staat een Mac-bouwstraat klaar. Voor TestFlight ook een Apple Developer-account |
| MSI voor Windows | Het EXE-bestand installeert per gebruiker zonder beheerdersrechten; een MSI voegt voor uw pc niets toe | Alleen nodig bij centraal beheer van veel pc's |
| Draagbare versie | De programma's hebben een database en achtergrondprogramma nodig | Niet geschikt |
| Automatisch bijwerken | Updates moeten ergens veilig worden aangeboden | Uw server (VPS) met https. Tot die tijd: nieuwe EXE over de oude installeren, gegevens blijven staan |
| Meldingen op afstand (push) | Vraagt sleutels van Google en Apple | Google Firebase-project en Apple Developer-account |

## Eén centrale server

De apps zijn voorbereid op een server met https; het serveradres vult u bij de eerste start in. In de winkelversies staat geen vast lokaal adres.
Clean Business PRO op de telefoon werkt **alleen** met een https-server. De test-APK's van de andere drie werken ook op uw eigen wifi.
Houd test en productie gescheiden: de testversie van Clean Business PRO heeft een eigen map, database en poorten.
