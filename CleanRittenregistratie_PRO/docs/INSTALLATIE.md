# Installatie – CLEAN RITTENREGISTRATIE PRO

De applicatie bestaat uit één server (Python + PostgreSQL) die de webinterface én de API voor de telefoon-apps levert.
Alle onderdelen zijn gratis en open source. Er worden geen betaalde diensten gebruikt of automatisch aangezet.

## 1. Windows 10/11 (kantoor-pc als server)

1. Start `CleanRittenregistratie_PRO_Setup.exe` (geen beheerdersrechten nodig). Windows kan een SmartScreen-melding tonen
   omdat het bestand niet is ondertekend: kies *Meer informatie → Toch uitvoeren*.
2. Na het kopiëren opent het installatievenster. Dat:
   - controleert Python 3.11+ en PostgreSQL 16 en installeert ze **alleen na uw "j"** via winget (gratis);
   - vraagt het wachtwoord van de PostgreSQL-beheerder `postgres` en maakt de eigen database `clean_ritten`
     met een willekeurig wachtwoord (opgeslagen in `backend\.env`, alleen leesbaar voor uw Windows-gebruiker);
   - controleert Tesseract OCR en installeert het **alleen na uw "j"** via winget (gratis; zonder Tesseract vult
     de gebruiker km-standen en bonnen zelf in). Voor Nederlandse tekst: kies in de Tesseract-installer het taalpakket
     *Dutch*; anders wordt Engels gebruikt (getallen worden dan ook goed gelezen);
   - installeert de Python-pakketten en maakt de tabellen en de eerste eigenaar aan.
3. Start via het bureaublad **CLEAN RITTENREGISTRATIE PRO**. De browser opent `http://localhost:8130`.
4. Eerste aanmelding: gegevens staan in `backend\data\EERSTE_WACHTWOORD.txt`. U moet het wachtwoord direct wijzigen
   en (rol Eigenaar/Administrator) tweestapsverificatie instellen. Verwijder daarna dat bestand.

Zonder Setup.exe: pak `CleanRittenregistratie_PRO.zip` uit en dubbelklik `Installeren.bat`.

Bijwerken: nieuwe Setup.exe uitvoeren. `backend\.env`, `backend\data` (documenten, sleutel, back-ups) en de database
blijven behouden. Verwijderen via *Apps en onderdelen* laat gegevens en database ook staan.

## 2. Ubuntu/Debian-server of VPS

```bash
unzip CleanRittenregistratie_PRO.zip && cd CleanRittenregistratie_PRO
sudo PUBLIC_URL=https://ritten.uwdomein.nl bash scripts/install-linux.sh
```
Het script installeert Python, PostgreSQL en Tesseract OCR met Nederlands en Engels (apt), maakt database en `.env`, en een systemd-dienst `clean_ritten`
op 127.0.0.1:8130. Zet er een HTTPS-proxy voor, bijvoorbeeld Caddy (gratis certificaat van Let's Encrypt):

```
ritten.uwdomein.nl {
    reverse_proxy 127.0.0.1:8130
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
.venv/bin/python -m app.manage init-db       # of: psql -U clean_ritten -d clean_ritten -f ../database/schema.sql
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8130
```

## 5. Telefoons

- **Browser/PWA**: open het serveradres op de telefoon en kies *Toevoegen aan beginscherm*.
- **Android-app**: de debug-APK uit GitHub Actions (artefact *CleanRittenregistratie_PRO-android-apk*) kan direct
  worden geïnstalleerd (*onbekende bronnen toestaan*). Voor de Play Store: zelf ondertekenen (zie hieronder).
- **iOS-app (iPhone)**: GitHub Actions bouwt bij elke wijziging het artefact *CleanRittenregistratie_PRO-ios* met:
  - `…-ios-niet-ondertekend.ipa` – de iPhone-app zonder ondertekening. iOS installeert alleen ondertekende apps:
    onderteken en installeer hem met een eigen Apple ID via een sideload-programma (bijv. Sideloadly of AltStore;
    met een gratis Apple ID 7 dagen geldig, daarna opnieuw), of gebruik de ondertekende variant hieronder.
  - `…-ios-simulator.zip` – voor de iOS-simulator in Xcode op een Mac.
  - `…-ios-ondertekend.ipa` – alleen als de secrets `IOS_CERT_P12_BASE64` (distributiecertificaat .p12, base64),
    `IOS_CERT_PASSWORD`, `IOS_TEAM_ID` en `IOS_PROFILE_CleanRittenregistratie_PRO` (provisioning profile, base64)
    in GitHub zijn ingesteld. Vereist het Apple Developer Program (betaald). Exportmethode via de variabele
    `IOS_EXPORT_METHOD` (standaard `ad-hoc`; `app-store` voor TestFlight/App Store).
  - Of zelf: open `web/ios/App/App.xcodeproj` in Xcode op een Mac, kies uw team en installeer op de iPhone.
- Bij de eerste start vraagt de app het **serveradres**: het adres dat in het zwarte startvenster op de pc staat (bv.
  `http://192.168.1.20:8130`, telefoon op dezelfde wifi) of `https://ritten.uwdomein.nl`. Een computernaam zoals
  `kantoor-pc` werkt op veel telefoons niet. Geef de pc in de router een vast IP-adres. Gebruik buiten het eigen netwerk
  altijd HTTPS.
- **Onderweg is de server niet nodig**: de app bewaart ritten en verzendt ze zodra de server weer bereikbaar is.
- Een **nieuwe debug-APK** kan een oude niet altijd bijwerken (andere testsleutel per bouw): controleer dat er niets meer
  *wachtend* staat, verwijder de oude app en installeer de nieuwe. Met een eigen sleutel (zie hieronder) speelt dit niet.
- Een chauffeur die *Dit apparaat onthouden* aan laat staan, blijft 90 dagen ingelogd. Telefoon kwijt? Reset het
  wachtwoord of zet het account op inactief onder *Instellingen → Accounts bestuurders*: alle sessies vervallen direct.

**Automatische ritten** werken alleen in de Android- en iOS-app (niet in de browser). De app vraagt zelf de
benodigde toestemmingen:

| Platform | Toestemmingen en instellingen |
|---|---|
| Android | Locatie (*tijdens gebruik van de app*; de voorgrondservice houdt de rit op de achtergrond bij), meldingen (Android 13+), *Apparaten in de buurt* (Bluetooth, Android 12+), *Fysieke activiteit*. Zet batterijoptimalisatie voor de app uit als de fabrikant apps agressief stopt. Na het herstarten van de telefoon toont de app een melding *Automatische rittenregistratie staat stil*: één tik opent de app en hervat het registreren. |
| iOS | Locatie (*Altijd* aanbevolen: dan start iOS de app na een flinke verplaatsing (± 500 m) vanzelf opnieuw als iOS hem op de achtergrond had gestopt of na een herstart van de telefoon – niet als de gebruiker de app zelf heeft weggeveegd; *Bij gebruik* werkt zolang de app niet is afgesloten), *Beweging en fitness*, Bluetooth. Achtergrondmodus *Locatie-updates* staat aan in het project. CarPlay en Bluetooth-audio worden herkend via de audioverbinding. |

De APK uit GitHub Actions bevat de eigen plugin *CleanAuto* (map `native/`). Het Android- en iOS-project worden bijgewerkt
met `python CleanSuite_Common/mobile_setup.py CleanRittenregistratie_PRO` gevolgd door `npx cap sync` in `web/`.
De native code is in CI gecompileerd maar **nog niet op fysieke toestellen getest**; test eerst met één toestel en één
auto voordat u het breed uitrolt.

Android ondertekenen: `keytool -genkey -v -keystore clean.jks -alias clean -keyalg RSA -keysize 2048 -validity 10000`,
daarna in Android Studio *Build → Generate Signed App Bundle*.

## 6. Back-up en herstel

- Automatisch: dagelijks om 02:00 (instelbaar), laatste 14 bewaard in `backend/data/backups`.
- Handmatig: *Beheer → Back-ups* of `Backup maken.bat` / `python -m app.manage backup`.
- Herstellen: *Beheer → Back-ups → Herstellen* (er wordt eerst automatisch een back-up "voor-herstel" gemaakt) of
  `python -m app.manage restore <zip>`.
- **Bewaar `backend/data/secret.key` apart en veilig**: zonder deze sleutel zijn versleutelde bestanden (foto's,
  handtekeningen, wachtwoorden van mailaccounts) in een back-up niet te lezen. De sleutel zit bewust niet in de back-up.

## 7. Koppelingen (optioneel)

- **CLEAN TIJDREGISTRATIE PRO** (inklokken na een rit): maak in Tijdregistratie *Beheer → API-sleutels* een sleutel
  met de rechten `inklokken` en `locaties:lezen`. Vul in Rittenregistratie *Instellingen → Koppelingen* het adres
  van Tijdregistratie (bv. `http://kantoor-pc:8120`) en de sleutel in. Geef bestuurders hetzelfde personeelsnummer
  als in Tijdregistratie.
- **CLEAN SMTP PRO**: *Instellingen → E-mail*: `route = smtp_pro`, adres en API-sleutel van SMTP PRO.
- **CLEAN BUSINESS PRO** of andere software: *Instellingen → API-sleutels* met alleen `ritten:lezen`,
  `voertuigen:lezen` of `kosten:lezen`. De API staat onder `/api/v1` (documentatie: `/api/docs`).
- **GPS-box / OBD-II**: *Hardwaremodules* → apparaat toevoegen → de getoonde OsmAnd-URL (met eenmalig token) in de
  tracker of in Traccar Client instellen. De server moet vanaf internet bereikbaar zijn (HTTPS).
  Zet bij de module **Automatische ritten** aan en kies de bestuurder om ritten zonder telefoon te laten registreren.
  Stuurt de box `odometer` (in meters, Traccar-conventie) mee, dan wordt die km-stand gebruikt; met `ignition=true/false`
  wordt contact aan/uit gebruikt voor start en stop. Zonder die waarden rekent de server met de GPS-afstand.

## 8. RDW, kaart en adressen

- RDW-opzoeken gebruikt de open data van de RDW (`opendata.rdw.nl`, datasets *Gekentekende voertuigen* en
  *Brandstof*). Gratis en zonder account; de server moet internet hebben.
- De kaart gebruikt standaard `tile.openstreetmap.org`. Dat is gratis maar bedoeld voor beperkt gebruik; stel bij
  veel gebruikers onder *Instellingen → Kaart* een eigen of andere tegelserver in.
- Adres bij coördinaten (automatische ritten): PDOK Locatieserver (`api.pdok.nl`), gratis, geen account. Uit te zetten
  onder *Instellingen → Adressen*; dan worden onbekende plekken als coördinaten bewaard en benoemt de bestuurder ze.
- Klantlocaties: importeer onder *Locaties → Importeren* een CSV of Excel (kolommen o.a. `klant`, `locatie`, `adres`,
  `postcode`, `plaats`, `lat`, `lon`, `type`, `externe_id`). CLEAN BUSINESS PRO levert dit bestand via
  *Klanten → Locaties exporteren (CSV)*. Zonder coördinaten zoekt de server ze op via PDOK.
