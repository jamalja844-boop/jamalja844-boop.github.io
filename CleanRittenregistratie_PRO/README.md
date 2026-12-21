# CLEAN RITTENREGISTRATIE PRO

Zelfstandige rittenregistratie en vlootbeheer voor Clean Schoonmaakbedrijf B.V.
(Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037 · info@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl).

- **Chauffeurs-app** (telefoon, Android/iOS of browser): grote START RIT / STOP RIT-knop, foto van de km-teller met
  OCR-voorstel dat de chauffeur zelf bevestigt (totaal-km, dagteller, snelheid en actieradius worden uit elkaar gehouden),
  ritsoort, vertrek-/aankomstadres met favorieten, tussenstops, privé-omrijkilometers en afwijkende route,
  GPS **alleen** tijdens een actieve zakelijke rit en alleen als de chauffeur het aanzet (zichtbaar symbool),
  offline start/stop (later verzonden zonder dubbele ritten), kosten met bon-OCR, voertuigdocumenten inzien,
  meldingen, en na de rit direct inklokken in CLEAN TIJDREGISTRATIE PRO (reistijd en werktijd gescheiden).
- **Automatische rittenregistratie** (optioneel, met toestemming van de bestuurder): instappen en wegrijden is genoeg.
  De app herkent het vertrek (GPS + bewegingssensor, Bluetooth van de auto, CarPlay/Android Auto of een GPS-box),
  slaat het aankomen bij een klant op (geofence 50/100/200 m, na ± 2 minuten stilstand), negeert verkeerslichten en
  files, stopt de rit na instelbare stilstand (standaard 10 minuten) en vraagt achteraf alleen wat hij niet zeker weet
  (onbekend adres benoemen, welke klant, welk voertuig, km-stand). Werkt offline, zonder dubbele ritten.
  Privé-modus bewaart alleen tijden en kilometers. Buiten de registratietijden wordt niets bijgehouden.
- **Locaties en live**: klant-/locatiedatabase per categorie met import uit CLEAN BUSINESS PRO, Excel en CSV, planning
  van klantbezoeken, live-kaart met statuskleuren en de dagroute, rapport *Klantbezoeken*.
- **Kantoor** (browser): vlootdashboard, ritten met kaart (OpenStreetMap), handmatige ritten en correcties met verplichte
  reden en logboek, goedkeuren, kosten beoordelen, voertuigen met RDW-opzoeken en kentekenbewijs-scan (zonder
  tenaamstellingscode), documentenvak met herinneringen (APK, lease, verzekering, onderhoud, rijbewijs, privé-limiet),
  bestuurders, hardwaremodules (GPS-box / OBD-II), rapportages in PDF en Excel, instellingen voor ritsoorten met
  fiscale behandeling en kilometervergoeding per periode, gebruikers en rollen, 2FA, back-ups, bewaartermijnen.
- Eigen database (`clean_ritten`), eigen poort **8130**, eigen instellingen en installatie.

| Map | Inhoud |
|---|---|
| `native/` | Eigen Capacitor-plugin *CleanAuto* (Bluetooth-auto, CarPlay/Android Auto, bewegingsherkenning) voor Android en iOS |
| `backend/` | FastAPI-server (Python), `app/core` = gedeelde basis (gekopieerd uit CleanSuite_Common) |
| `web/` | React + TypeScript webinterface en Capacitor-projecten (`web/android`, `web/ios`) |
| `database/` | `install_db.sql` (database aanmaken), `schema.sql` (alle tabellen) |
| `scripts/` | `installeren.ps1` (Windows), `install-linux.sh` (Ubuntu/VPS) |
| `installer/` | NSIS-script voor `CleanRittenregistratie_PRO_Setup.exe` |
| `docs/` | Installatie, handleiding, privacy (AVG) en fiscale eisen |

Snel starten: [docs/INSTALLATIE.md](docs/INSTALLATIE.md). Gebruik: [docs/HANDLEIDING.md](docs/HANDLEIDING.md).
Privacy en Belastingdienst: [docs/PRIVACY-AVG.md](docs/PRIVACY-AVG.md).

## Wat heeft wat nodig

| Functie | Nodig |
|---|---|
| Ritten, kosten, rapportages, vloot | Alleen deze software + PostgreSQL (gratis) op een pc of server |
| OCR (km-teller, kentekenbewijs, bonnen) | Tesseract OCR (gratis, open source) op de server; zonder Tesseract vult de gebruiker zelf in |
| RDW-gegevens | Internettoegang van de server naar `opendata.rdw.nl` (gratis open data, geen account) |
| Kaart | Internet naar de OpenStreetMap-tegelserver (gratis, met gebruiksbeleid) of een eigen tegelserver |
| GPS van de telefoon (handmatige rit) | Telefoon met GPS; in de browser alleen via HTTPS. De app moet open blijven tijdens de rit |
| Automatische ritten | De **Android- of iOS-app** (niet de browser/PWA: een browser kan niet op de achtergrond meten). Android: zichtbare vaste melding (voorgrondservice); na een herstart van de telefoon verschijnt een melding om de app met één tik te hervatten (Android staat niet toe dat de app dan zelf locatie gaat meten zonder achtergrondlocatie-toestemming, en die vragen we bewust niet). iPhone: locatie *Altijd* aanbevolen – iOS start de app dan na een flinke verplaatsing vanzelf opnieuw (ook na een herstart), behalve als de gebruiker hem zelf heeft weggeveegd. iPhone-app als .ipa uit GitHub Actions (zie INSTALLATIE). Getest met unit- en scenariotests; nog **niet op fysieke toestellen getest** |
| Herkenning van de auto | Bluetooth van de auto (MAC-adres of naam per voertuig instellen) of CarPlay/Android Auto; anders alleen GPS + bewegingssensor |
| Adres bij coördinaten | PDOK Locatieserver (gratis overheidsdienst, geen account, internet van de server naar `api.pdok.nl`); uit te zetten |
| Automatische ritten met GPS-box | Tracker met OsmAnd-protocol; km-teller (`odometer`, meters) en contact (`ignition`) worden gebruikt als de box ze meestuurt |
| GPS-box / OBD-II | Eigen tracker met OsmAnd-protocol (bijv. Traccar Client) en een via internet bereikbare server |
| Inklokken na een rit | CLEAN TIJDREGISTRATIE PRO met een API-sleutel |
| Telefoons buiten kantoor | Server via internet bereikbaar, bij voorkeur HTTPS (gratis via Caddy/Let's Encrypt) |
| iPhone-app installeren | Niet-ondertekende .ipa uit GitHub Actions + eigen Apple ID en sideload-programma (gratis, 7 dagen), of Apple Developer Program voor een ondertekende .ipa |
| App in Play Store / App Store | Google Play-ontwikkelaarsaccount / Apple Developer Program en ondertekening |
| Windows-installer zonder SmartScreen-waarschuwing | Code-ondertekeningscertificaat (betaald) |

## Ontwikkelen en testen

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt -r tests/requirements-test.txt
DATABASE_URL=postgresql+psycopg://clean_ritten:clean_ritten@localhost:5432/clean_ritten_test pytest -q tests
cd ../web && npm ci && npm run build      # tsc + detector/engine-tests (node) + bouwt naar backend/web
python ../../CleanSuite_Common/mobile_setup.py CleanRittenregistratie_PRO && npx cap sync   # Android/iOS-projecten
python ../../CleanSuite_Common/build_release.py CleanRittenregistratie_PRO   # ZIP + Setup.exe in dist/
```
Testgegevens (uitsluitend fictief, via de API op een lege installatie):
`python -m tests.seed_testdata http://127.0.0.1:8130 <eigenaar-e-mail> <wachtwoord>`.
