# Overzicht van alle apps

Clean Schoonmaakbedrijf B.V. · 25 december 2026

## Welke apps zijn er

| App | Versie | Windows | Android | iPhone en iPad |
|---|---|---|---|---|
| **Clean Business PRO** (kantoor en medewerkersportaal) | 1.6.1 | EXE, plus aparte testversie | APK en AAB | bouw loopt, nog geen bestand |
| **Clean Tijdregistratie** (inklokken met NFC, QR en knop) | 1.4.0 | EXE | APK en AAB | bouw loopt, nog geen bestand |
| **Clean Rittenregistratie** | 1.0.2 | EXE | APK en AAB | bouw loopt, nog geen bestand |
| **Clean SMTP** (e-mail versturen) | 1.0.1 | EXE | APK en AAB | bouw loopt, nog geen bestand |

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

## Installatietests op echte systemen

Uitgevoerd op testcomputers van GitHub, met alleen fictieve gegevens.

| Onderdeel | Resultaat |
|---|---|
| Windows: Clean Business PRO en de testversie (eindcontrole van 1.6.1 loopt nog) | installeren, starten, inloggen, uren naar Excel en PDF, bijwerken met behoud van gegevens, verwijderen: geslaagd |
| Android: Clean Tijdregistratie | 14 van 14 geslaagd: inloggen, in- en uitklokken, gps, camera, QR-code, foto, video, scan zonder bereik en later verzenden |
| Android: Clean SMTP | installeren, inloggen en overzicht openen: geslaagd |
| Android: Clean Rittenregistratie | installeren en inloggen: geslaagd; gps-rit op de telefoon: test loopt nog |
| Android: Clean Business PRO | installeren en starten: geslaagd; inloggen op de telefoon nog niet getest |
| iPhone en iPad (gesimuleerd) | test loopt nog |
| Server (Linux met https) | alle vier de apps installeren, inloggen, gescheiden databases, bijwerken, back-up maken en terugzetten: geslaagd |

## Wat een echt toestel nodig heeft

- **NFC.** De app verwerkt een scan goed zoals Android die doorgeeft, maar er is nog geen echte tag gelezen of beschreven. NFC geldt dus nog niet als bewezen.
- **NFC op de iPhone.** Dat vraagt een ondertekende app en een echte iPhone.
- Vingerafdruk en gezichtsherkenning.
- Gps tijdens het rijden, met de telefoon op slot, en autoherkenning via Bluetooth.
- Uw eigen server en uw eigen gegevens.

## Wat er niet is, en waarom

| Onderdeel | Reden | Wat is nodig |
|---|---|---|
| Expo-builds en Expo-links | Er is geen Expo-project; de apps zijn met Capacitor gemaakt. De Expo-bouwdienst (EAS) is bedoeld voor Expo en React Native | Capacitor houden. De iPhone-apps worden op een Mac bij GitHub gebouwd, dus Expo is niet nodig |
| TestFlight-links en installeren op een iPhone | Apple staat dit alleen toe met een ondertekende app | Apple Developer-account (ongeveer € 99 per jaar). De stappen staan in *iPhone en iPad naar TestFlight* |
| MSI voor Windows | Het EXE-bestand installeert per gebruiker zonder beheerdersrechten; een MSI voegt voor uw pc niets toe | Alleen nodig bij centraal beheer van veel pc's |
| Draagbare versie | De programma's hebben een database en achtergrondprogramma nodig | Niet geschikt |
| Automatisch bijwerken | Updates moeten ergens veilig worden aangeboden | Uw server (VPS) met https; de installatie daarvoor is klaar. Tot die tijd: nieuwe EXE over de oude installeren, gegevens blijven staan |
| Meldingen op afstand (push) | Vraagt sleutels van Google en Apple | Google Firebase-project en Apple Developer-account |

## Eén centrale server

Er is een installatiepakket dat alle vier de apps op één Linux-server zet, met https, een eigen database per app en een dagelijkse back-up. Zo werken
de apps ook als uw computer uitstaat. De handleiding is *Alle apps op uw eigen server*. Het pakket is getest, maar nog niet op uw eigen server geplaatst.

De telefoon-apps bevatten geen vast lokaal adres; het serveradres vult u bij de eerste start in. Clean Business PRO op de telefoon werkt **alleen** met https.
De test-APK's van de andere drie werken ook op uw eigen wifi. Uren in Tijdregistratie komen niet vanzelf in Clean Business PRO; de apps hebben elk een eigen database.
