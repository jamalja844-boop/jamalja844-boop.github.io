# Installatie – CLEAN TIJDREGISTRATIE PRO

De applicatie bestaat uit één server (Python + PostgreSQL) die de webinterface én de API voor de telefoon-apps levert.
Alle onderdelen zijn gratis en open source. Er worden geen betaalde diensten gebruikt of automatisch aangezet.

## 1. Windows 10/11 (kantoor-pc als server)

1. Start `CleanTijdregistratie_PRO_Setup.exe` (geen beheerdersrechten nodig). Windows kan een SmartScreen-melding tonen
   omdat het bestand niet is ondertekend: kies *Meer informatie → Toch uitvoeren*.
2. Na het kopiëren opent het installatievenster. Dat:
   - controleert Python 3.11+ en PostgreSQL 16 en installeert ze **alleen na uw "j"** via winget (gratis);
   - vraagt het wachtwoord van de PostgreSQL-beheerder `postgres` en maakt de eigen database `clean_tijd`
     met een willekeurig wachtwoord (opgeslagen in `backend\.env`, alleen leesbaar voor uw Windows-gebruiker);
   - installeert de Python-pakketten en maakt de tabellen en de eerste eigenaar aan.
3. Start via het bureaublad **CLEAN TIJDREGISTRATIE PRO**. De browser opent `http://localhost:8120`.
4. Eerste aanmelding: gegevens staan in `backend\data\EERSTE_WACHTWOORD.txt`. U moet het wachtwoord direct wijzigen
   en (rol Eigenaar/Administrator) tweestapsverificatie instellen. Verwijder daarna dat bestand.

Zonder Setup.exe: pak `CleanTijdregistratie_PRO.zip` uit en dubbelklik `Installeren.bat`.

Bijwerken: nieuwe Setup.exe uitvoeren. `backend\.env`, `backend\data` (documenten, sleutel, back-ups) en de database
blijven behouden. Verwijderen via *Apps en onderdelen* laat gegevens en database ook staan.

## 2. Ubuntu/Debian-server of VPS

```bash
unzip CleanTijdregistratie_PRO.zip && cd CleanTijdregistratie_PRO
sudo PUBLIC_URL=https://uren.uwdomein.nl bash scripts/install-linux.sh
```
Het script installeert Python en PostgreSQL (apt), maakt database en `.env`, en een systemd-dienst `clean_tijd`
op 127.0.0.1:8120. Zet er een HTTPS-proxy voor, bijvoorbeeld Caddy (gratis certificaat van Let's Encrypt):

```
uren.uwdomein.nl {
    reverse_proxy 127.0.0.1:8120
}
```

## 3. Docker

```bash
DB_PASSWORD='kies-een-sterk-wachtwoord' docker compose up -d --build
docker compose exec app cat /data/EERSTE_WACHTWOORD.txt
```

## 4. Handmatig (eigen PostgreSQL)

```bash
psql -U postgres -v pw="'sterk-wachtwoord'" -f database/install_db.sql
cp backend/.env.example backend/.env    # vul het wachtwoord in bij DATABASE_URL
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.manage init-db       # of: psql -U clean_tijd -d clean_tijd -f ../database/schema.sql
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8120
```

## 5. Telefoons

- **Browser/PWA**: open het serveradres op de telefoon en kies *Toevoegen aan beginscherm*.
- **Android-app**: de debug-APK uit GitHub Actions (artefact *CleanTijdregistratie_PRO-android-apk*) kan direct
  worden geïnstalleerd (*onbekende bronnen toestaan*). Voor de Play Store: zelf ondertekenen (zie hieronder).
- **iOS-app**: open `web/ios/App/App.xcodeproj` in Xcode op een Mac, kies uw team en installeer. Vereist een
  Apple Developer-account voor installatie buiten de simulator.
- Bij de eerste start vraagt de app het **serveradres** (bv. `https://uren.uwdomein.nl` of `http://kantoor-pc:8120`
  in het eigen wifi-netwerk). Gebruik buiten het eigen netwerk altijd HTTPS.

Android ondertekenen: `keytool -genkey -v -keystore clean.jks -alias clean -keyalg RSA -keysize 2048 -validity 10000`,
zet daarna `CLEAN_KEYSTORE`, `CLEAN_KEYSTORE_PASSWORD` en `CLEAN_KEY_ALIAS` als omgevingsvariabelen en voer in `web/android` uit: `./gradlew bundleRelease`.

### NFC-tags die de app vanzelf openen

1. Zet de server op een **vast https-adres** (`PUBLIC_URL`). Dat adres komt op de tags; wijzigt het later, dan moeten alle tags opnieuw
   geprogrammeerd worden. De apps zijn voorbereid op `uren.cleanschoonmaakbedrijf.nl`. Ander adres: Android bouwen met
   `-PcleanHost=uw.adres.nl`, iPhone `CLEAN_HOST` in het Xcode-project wijzigen.
2. **iPhone**: Apple Developer Program, app-id `nl.cleanschoonmaakbedrijf.tijdregistratie` met *NFC Tag Reading* en *Associated Domains*.
3. **Android**: maak een uploadsleutel (`keytool -genkeypair -keystore clean.jks -alias clean -keyalg RSA -keysize 4096 -validity 10000`) en
   bewaar die buiten het project. Zet `CLEAN_KEYSTORE`, `CLEAN_KEYSTORE_PASSWORD` en `CLEAN_KEY_ALIAS` als omgevingsvariabelen en bouw
   met `./gradlew bundleRelease` het bestand voor Google Play.
4. Vul onder *Beheer → App-koppeling* het Apple Team ID en de SHA-256-vingerafdruk in (Play Console → App-ondertekening). De server
   publiceert dan `/.well-known/apple-app-site-association` en `/.well-known/assetlinks.json`; die moeten zonder inlog bereikbaar zijn.
5. Test op echte toestellen: app open, op de achtergrond, dicht, vliegtuigstand (Android) en een tweede scan binnen een minuut.

## 6. Back-up en herstel

- Automatisch: dagelijks om 02:00 (instelbaar), laatste 14 bewaard in `backend/data/backups`.
- Handmatig: *Beheer → Back-ups* of `Backup maken.bat` / `python -m app.manage backup`.
- Herstellen: *Beheer → Back-ups → Herstellen* (er wordt eerst automatisch een back-up "voor-herstel" gemaakt) of
  `python -m app.manage restore <zip>`.
- **Bewaar `backend/data/secret.key` apart en veilig**: zonder deze sleutel zijn versleutelde bestanden (foto's,
  handtekeningen, wachtwoorden van mailaccounts) in een back-up niet te lezen. De sleutel zit bewust niet in de back-up.

## 7. Koppelingen (optioneel)

- CLEAN SMTP PRO: *Beheer → Instellingen → mail*: `route = smtp_pro`, adres en API-sleutel van SMTP PRO.
- Rittenregistratie PRO / CLEAN BUSINESS PRO: maak in *Beheer → API-sleutels* een sleutel met alleen de benodigde
  rechten (`inklokken`, `registraties:lezen`, …). De API staat onder `/api/v1` (documentatie: `/api/docs`).
