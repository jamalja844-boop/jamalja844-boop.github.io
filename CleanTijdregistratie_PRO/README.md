# CLEAN TIJDREGISTRATIE PRO

Zelfstandige urenregistratie, planning en loonvoorbereiding voor Clean Schoonmaakbedrijf B.V.
(Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037 · info@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl).

- **Medewerkers-app** (telefoon, tablet, Android/iOS): grote groene/rode in-/uitklokknoppen, pauze, QR-code per locatie,
  optionele locatiecontrole, handmatige uren met goedkeuring, foto's, taken en checklist, planning, verlof, ziekmelding
  (zonder medische gegevens), weekbriefje tekenen, meldingen, werkt offline (acties worden later verzonden).
- **Beheer** (browser): realtime dashboard, registraties met correctiegeschiedenis, planning met slepen en neerzetten
  (week/dag/maand, publiceren, week kopiëren), weekbriefjes (PDF/Excel, versturen naar uren@cleanschoonmaakbedrijf.nl
  pas na uw klik), verlof en ziekte, medewerkers met loonhistorie, klanten en locaties met QR-PDF,
  loon (tarieven, toeslagen, overuren, reiskosten, 4-weken/maand, afsluiten), rapportages (PDF/Excel), gebruikers en rollen,
  2FA, logboek, API-sleutels, back-ups en herstel, bewaartermijnen, systeemstatus.
- Eigen database (`clean_tijd`), eigen poort **8120**, eigen instellingen en installatie.

| Map | Inhoud |
|---|---|
| `backend/` | FastAPI-server (Python), `app/core` = gedeelde basis (gekopieerd uit CleanSuite_Common) |
| `web/` | React + TypeScript webinterface en Capacitor-projecten (`web/android`, `web/ios`) |
| `database/` | `install_db.sql` (database aanmaken), `schema.sql` (alle tabellen) |
| `scripts/` | `installeren.ps1` (Windows), `install-linux.sh` (Ubuntu/VPS) |
| `installer/` | NSIS-script voor `CleanTijdregistratie_PRO_Setup.exe` |
| `docs/` | Installatie, handleiding, privacy (AVG) |

Snel starten: zie [docs/INSTALLATIE.md](docs/INSTALLATIE.md). Gebruik: [docs/HANDLEIDING.md](docs/HANDLEIDING.md).
Privacy: [docs/PRIVACY-AVG.md](docs/PRIVACY-AVG.md).

## Wat heeft wat nodig

| Functie | Nodig |
|---|---|
| Alles behalve onderstaande | Alleen deze software + PostgreSQL (gratis) op een pc of server |
| Telefoons buiten kantoor | De server moet via internet bereikbaar zijn (VPS of port-forwarding), bij voorkeur met HTTPS (gratis via Caddy/Let's Encrypt) |
| E-mail van weekbriefjes | Een SMTP-account (bestaand mailadres) of CLEAN SMTP PRO; zonder mailinstelling blijft alles concept |
| Biometrie (vingerafdruk/Face ID) | De Android- of iOS-app op een toestel met biometrie; in de browser niet beschikbaar |
| Pushmeldingen op het vergrendelscherm | Niet ingebouwd: vereist Firebase (Google) / Apple Push met ontwikkelaarsaccount. Meldingen verschijnen in de app (realtime) |
| Android-app in Play Store / iOS in App Store | Google Play-ontwikkelaarsaccount (eenmalig) / Apple Developer Program (jaarlijks) en ondertekening |
| Windows-installer zonder SmartScreen-waarschuwing | Code-ondertekeningscertificaat (betaald) |

## Ontwikkelen en testen

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt -r tests/requirements-test.txt
DATABASE_URL=postgresql+psycopg://clean_tijd:clean_tijd@localhost:5432/clean_tijd_test pytest -q tests
cd ../web && npm ci && npm run build      # bouwt naar backend/web
python ../../CleanSuite_Common/build_release.py CleanTijdregistratie_PRO   # ZIP + Setup.exe in dist/
```
Testgegevens (uitsluitend fictief): `python tests/seed_testdata.py` op een lege database.
