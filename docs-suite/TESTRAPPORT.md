# Testrapport – CLEAN SOFTWARE SUITE PRO

Datum: 21 december 2026. Alle tests zijn uitgevoerd met **fictieve testgegevens** op aparte testdatabases
(`*_test`). Er zijn geen echte e-mails verzonden (lokale SMTP-sink) en geen echte locaties van medewerkers
geregistreerd: GPS, beweging en Bluetooth zijn in de tests nagebootste meetreeksen (`tests/rit-scenarios.json`), de
productiecode accepteert geen gesimuleerde locaties (Capacitor-vlag `simulated` wordt genegeerd).

## Samenvatting

| Onderdeel | Soort test | Resultaat |
|---|---|---|
| CLEAN SMTP PRO | pytest (API, SMTP tegen lokale server, DKIM, bounces, afmelden, rapporten) | **24 geslaagd** |
| CLEAN TIJDREGISTRATIE PRO | pytest (klokken, offline, planning, loonperiode, rapporten, back-up/herstel) | **23 geslaagd** |
| CLEAN RITTENREGISTRATIE PRO | pytest (ritten, OCR, RDW, rapporten, GPS-box, automatische ritten, 17 rij-scenario's) | **56 geslaagd** |
| CLEAN RITTENREGISTRATIE PRO – app | `node --test`: detector (zelfde 17 scenario's) en AutoEngine (offline, herstart, privé, vragen) | **28 geslaagd** |
| CLEAN BUSINESS PRO | pytest (o.a. nieuwe export klantlocaties voor Rittenregistratie) | **55 geslaagd** |
| Webinterfaces (3 apps + Business Pro) | TypeScript-typecheck (`tsc --noEmit`) en productie-build (Vite) | **zonder fouten** |
| Database | `database/schema.sql` van Rittenregistratie op lege PostgreSQL-database | **25 tabellen, zonder fouten** |
| Installatiebestanden | `build_release.py`: ZIP + Setup.exe (NSIS) per app | **gebouwd** (zie onder) |
| Android / iOS | GitHub Actions: debug-APK, iPhone-build (.ipa, niet ondertekend) en simulatorbuild met de eigen plugin *CleanAuto* | zie *CI* onder |
| Interface | Playwright-schermafbeeldingen (chauffeursapp, live, locaties, instellingen, voertuig, rapporten) | geen paginafouten |

## Automatische rittenregistratie – geteste situaties

Dezelfde scenario's draaien in de server (Python) én in de app (TypeScript), zodat beide exact hetzelfde beslissen:

| Scenario | Verwacht en gecontroleerd |
|---|---|
| Praktijkvoorbeeld | 08:00 vertrek Zeist → 08:30 aankomst klant Utrecht, opgeslagen 08:32; 09:30 vertrek → 5 min file → 10:15 onbekend adres, aankomsttijd = moment van stilstand |
| Verkeerslichten en korte stops | blijven één rit |
| Langs de klant rijden | telt niet als bezoek |
| Korte stop bij klant | onder de klant-stilstandtijd geen bezoek |
| Parkeergarage / tunnel zonder GPS | rit loopt door, stopt op laatste goede positie |
| Slechte GPS bij stilstand | geen spookrit door verspringende posities |
| Lopen, fietsen | geen autorit |
| Trein (OV) | vraagt om bevestiging |
| Wisselen van voertuig | nieuwe rit met het andere voertuig |
| Lange file met auto-Bluetooth | blijft één rit zolang de auto verbonden is |
| Buiten registratietijd | niets vastgelegd (ook op de server geweigerd) |
| GPS-box | rit met km-teller (`odometer`) en contact (`ignition`) |
| Alleen GPS zonder sensor, te korte verplaatsing, posities zonder snelheid | juiste start/geen rit |

Server-tests daarnaast: toestemming verplicht en met versie; registratievenster in de backend; rechten voertuig ↔
bestuurder; klantaankomst + idempotent (geen dubbele ritten bij opnieuw verzenden); onbekend adres via PDOK (nagebootste
dienst) en benoemen; meerdere klanten in één straat met planning en bij twijfel een vraag; privé-modus slaat géén
adres/route/positie op; voertuigbevestiging "nee" annuleert de rit; handmatige rit wordt niet door een automatisch stop
beëindigd; locaties CRUD + import CSV en Excel; privé-locaties alleen zichtbaar voor de bestuurder; totalen van het rapport
*Klantbezoeken* gelijk aan de ritten.

App-tests (AutoEngine): offline + herstart van de app → elke rit precies één keer op de server; privé → geen punten,
live-status of klokvragen; korte ongeldige rit offline → niets verzonden; onbekend voertuig blokkeert tot de keuze;
onbekende Bluetooth-apparaten genegeerd; door de server geweigerde start → bijbehorend einde niet verzonden;
uitgeschakeld → niets vastgelegd.

## Totalen PDF, Excel en dashboard

Het ritrapport toont per rit ook de kilometervergoeding en de afwijkende route/opmerking. Een test controleert dat
de vergoedingen per rit in Excel optellen tot hetzelfde totaal als het vergoedingsrapport en het dashboard. De
kolombreedtes in de PDF zijn opnieuw verdeeld, zodat adressen leesbaar blijven (A4 liggend, gecontroleerd als afbeelding).

Per app is getest dat de totalen in PDF, Excel en dashboard uit dezelfde berekening komen en gelijk zijn
(`test_reports_totals_match_dashboard_pdf_excel`, `test_costs_report_matches_dashboard`,
`test_customer_report_totals_match_trips`, `test_report_totals_match_dashboard_pdf_excel` en
`test_reports_totals_match_dashboard_pdf_and_excel`).

## Gebouwde bestanden (dist/)

| Bestand | Grootte |
|---|---|
| CleanSMTP_PRO.zip / CleanSMTP_PRO_Setup.exe | 0,5 MB / 0,5 MB |
| CleanTijdregistratie_PRO.zip / CleanTijdregistratie_PRO_Setup.exe | 0,5 MB / 0,6 MB |
| CleanRittenregistratie_PRO.zip / CleanRittenregistratie_PRO_Setup.exe | 0,7 MB / 0,7 MB |
| CleanSoftwareSuite_PRO_compleet.zip | alle apps + gedeelde code + dit rapport |

De Setup.exe-bestanden zijn echte NSIS-installers (PE32), maar **niet ondertekend**: Windows SmartScreen toont een
waarschuwing tot er een (betaald) code-ondertekeningscertificaat wordt gebruikt. APK en iOS-build worden door GitHub
Actions gebouwd (artefacten `<App>-android-apk`); de APK is een debug-build, de iPhone-build is een niet-ondertekende .ipa plus een simulatorversie.

## CI (GitHub Actions)

Workflow *Clean Suite – testen en bouwen*: Python-tests van alle apps op PostgreSQL, controle dat de gedeelde code
gesynchroniseerd is, typecheck + build van de webinterfaces, ZIP's en Setup.exe, stille installatie van Setup.exe op
Windows, debug-APK per app en per app een iPhone-build (.ipa) en simulatorbuild (artefact `<App>-ios`). Dit is de enige plek waar de native code (Java/Swift van de
plugin *CleanAuto*) wordt gecompileerd. Resultaat van de laatste run: zie de pull request.

## Schone installatie en eerste gebruik (22-12-2026)

CLEAN RITTENREGISTRATIE PRO is uit de ZIP geïnstalleerd met een lege database (Linux) en via de schermen in gebruik
genomen met fictieve gegevens: eerste wachtwoord wijzigen, bestuurder, voertuig en account aanmaken, inloggen op
telefoonformaat, automatisch registreren aanzetten, app herstarten terwijl de server onbereikbaar is, handmatige rit
zonder server starten, verzending na herstel, uitloggen. Alle stappen slagen. Gevonden en hersteld:

| Fout | Gevolg | Oplossing |
|---|---|---|
| App gestart zonder verbinding logde uit | Onderweg geen automatische ritten | Alleen een echte weigering van de server logt uit |
| Sessie verliep na 10 uur | Chauffeur moest dagelijks inloggen | Chauffeurs 90 dagen op een onthouden toestel; kantoor blijft 10 uur |
| Offline ritten gewist bij verlopen sessie of serverfout | Verlies van een handmatige rit | Blijven in de wachtrij |
| Doelversie Android 37 | Server op lokale wifi geblokkeerd op Android 17 | Doelversie 36; CI controleert dit in de APK |
| Serveradres zonder `http://` | Geen verbinding | Wordt aangevuld; het startvenster toont het juiste adres |
| Verzoek naar onbereikbare server zonder tijdslimiet | App kon lang blijven laden | Na 25 seconden *geen verbinding* (app) |
| PostgreSQL werd stil geïnstalleerd | Onbekend beheerderswachtwoord | Installatievenster vraagt het wachtwoord (niet op Windows getest) |

## Niet getest – vereist toestel, hardware of account

- **Automatische ritten op echte telefoons en auto's** (Android en iPhone): achtergrondgedrag, batterijverbruik,
  Bluetooth-herkenning van een echte auto, CarPlay/Android Auto. Dit kan alleen op fysieke toestellen in een auto.
  Advies: proefperiode met één bestuurder en één auto.
- **Melding na herstart (Android)** en **herstart via locatiewijziging (iOS)**: in CI gecompileerd, niet op een toestel getest.
- **Ondertekende iPhone-app**: de CI-stap draait alleen met Apple-secrets en is daarom nog niet uitgevoerd.
- **GPS-box/OBD-II** met een echt apparaat (getest met nagebootste OsmAnd-berichten).
- **iOS op een iPhone**: vereist een Mac met Xcode en een Apple Developer-account voor ondertekening.
- **Play Store / App Store**: ontwikkelaarsaccounts en ondertekening.
- **Kaarttegels** van OpenStreetMap live (geblokkeerd in de ontwikkelomgeving).
- Live gecontroleerd (21-12-2026, na vrijgave van het netwerk): RDW-opzoeken met een echt kenteken (merk, model,
  brandstof, catalogusprijs, CO₂), PDOK adres bij coördinaten en adres → coördinaten, en het bestaan van
  `play-services-location` 21.3.0.
