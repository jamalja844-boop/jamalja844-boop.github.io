# CLEAN SMTP PRO

Zelfstandige e-mailverzending voor Clean Schoonmaakbedrijf B.V.
(Laan van Vollenhove 2081, 3706 GS Zeist · 030-2378037 · info@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl).

- **SMTP-accounts** met STARTTLS/SSL, versleuteld opgeslagen wachtwoord, verbindingstest, testmail, uur- en daglimiet
  en doel (transactioneel / nieuwsbrief / beide). Een account wordt nooit gewisseld om een limiet te omzeilen:
  berichten wachten tot het tijdvenster weer ruimte heeft.
- **Afzenderdomeinen** met controle van SPF, DKIM, DMARC en MX (echte DNS-opvraging) met Nederlandstalig advies,
  eigen DKIM-sleutel (RSA 2048, versleuteld opgeslagen) en ondertekening zodra het DNS-record klopt.
- **Wachtrij** met herhaalpogingen (instelbare wachttijden), harde bounces → onderdrukkingslijst, DSN-verwerking.
- **Editor**: blokken slepen (kop, tekst, afbeelding, knop, logo, kolommen, scheiding, ruimte, HTML) of eigen HTML,
  voorbeeld voor desktop, mobiel en platte tekst, personalisatie (`{{voornaam}}`, `{{bedrijf}}`, `{{afmeldlink}}` …).
- **Contacten** met import uit Excel/CSV (ontdubbelen, kolommen koppelen), registratie van toestemming
  (grondslag, bron, tekst, tijdstip), double opt-in, lijsten, afmeldpagina met één-klik-afmelden (RFC 8058),
  onderdrukkingslijst en AVG-export/verwijderen.
- **Campagnes** met goedkeuring (optioneel vier-ogenprincipe), inplannen, bijlagen, testmail en annuleren.
- **API** (`/api/v1`) voor transactionele mail uit de andere CLEAN-apps, met API-sleutels per toepassing,
  en ondertekende **webhooks** (HMAC-SHA256).
- **Dashboard en rapportages** (dag t/m jaar en aangepast, PDF en Excel) met uitsluitend echte gegevens:
  verzonden, uitgesteld, mislukt, bounce, onderdrukt, afgemeld. **Er worden geen openingen, klikken of
  "spamplaatsing" getoond**: dat is niet betrouwbaar te meten en wordt daarom niet verzonnen.
- Eigen database (`clean_smtp`), eigen poort **8110**, eigen instellingen en installatie.

| Map | Inhoud |
|---|---|
| `backend/` | FastAPI-server (Python), `app/core` = gedeelde basis (gekopieerd uit CleanSuite_Common) |
| `web/` | React + TypeScript webinterface en Capacitor-projecten (`web/android`, `web/ios`) |
| `database/` | `install_db.sql` (database aanmaken), `schema.sql` (alle tabellen) |
| `scripts/` | `installeren.ps1` (Windows), `install-linux.sh` (Ubuntu/VPS), `bounce_pipe.py` (bounces uit Postfix) |
| `installer/` | NSIS-script voor `CleanSMTP_PRO_Setup.exe` |
| `docs/` | Installatie, handleiding, privacy (AVG) en eigen mailserver op een VPS |

Snel starten: [docs/INSTALLATIE.md](docs/INSTALLATIE.md). Gebruik: [docs/HANDLEIDING.md](docs/HANDLEIDING.md).
Privacy en antispamregels: [docs/PRIVACY-AVG.md](docs/PRIVACY-AVG.md). Eigen mailserver: [docs/VPS-MAILSERVER.md](docs/VPS-MAILSERVER.md).

## Wat heeft wat nodig

| Functie | Nodig |
|---|---|
| Beheer, editor, contacten, rapportages | Alleen deze software + PostgreSQL (gratis) op een pc of server |
| Daadwerkelijk e-mail versturen | Een SMTP-account dat u al heeft (bijv. van uw hostingpakket of Microsoft 365) **of** een eigen mailserver (zie VPS-MAILSERVER.md). CLEAN SMTP PRO koopt of activeert zelf niets |
| SPF/DKIM/DMARC-controle | Internettoegang van de server voor DNS-opvragingen; DNS-records zet u zelf bij uw domeinbeheerder |
| Afmeldlink en double opt-in | De server moet via internet bereikbaar zijn (`PUBLIC_URL`, bij voorkeur HTTPS) |
| Automatische bounceverwerking | Een eigen mailserver (Postfix) met `bounce_pipe.py`, of handmatige invoer via de API; harde weigeringen tijdens het verzenden worden altijd herkend |
| App in Play Store / App Store | Google Play-ontwikkelaarsaccount / Apple Developer Program en ondertekening |
| Windows-installer zonder SmartScreen-waarschuwing | Code-ondertekeningscertificaat (betaald) |

Uw SMTP-aanbieder bepaalt hoeveel u mag versturen. Stel de uur- en daglimieten van elk account in op (of onder)
de limieten uit uw abonnement.

## Ontwikkelen en testen

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt -r tests/requirements-test.txt
DATABASE_URL=postgresql+psycopg://clean_smtp:clean_smtp@localhost:5432/clean_smtp_test pytest -q tests
cd ../web && npm ci && npm run build      # bouwt naar backend/web
python ../../CleanSuite_Common/build_release.py CleanSMTP_PRO   # ZIP + Setup.exe in dist/
```
De tests gebruiken een lokale test-SMTP-server (aiosmtpd op 127.0.0.1) en nep-DNS; er gaat geen e-mail naar buiten.
