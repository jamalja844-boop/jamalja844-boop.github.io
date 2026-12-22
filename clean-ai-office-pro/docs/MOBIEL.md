# CLEAN AI OFFICE PRO op uw telefoon

Er zijn drie manieren, van snel naar officieel. Alle drie tonen hetzelfde kantoor; uw gegevens
blijven op uw eigen server.

> **Eerst nodig voor elke manier:** de server moet vanaf internet bereikbaar zijn via **https**.
> Zolang het programma alleen op uw Windows-pc draait (127.0.0.1), kan uw telefoon er buiten
> kantoor niet bij. Zet daarom eerst de VPS-versie op met een eigen (sub)domein, bijvoorbeeld
> `https://office.cleanschoonmaakbedrijf.nl` (zie [VPS.md](VPS.md), ca. € 5–10 per maand).

---

## 1. Direct: installeren vanuit de browser (gratis, geen app store)

De webinterface is een installeerbare app (PWA): eigen icoon met het logo, volledig scherm,
werkt op iPhone en Android.

- **iPhone/iPad (Safari):** open uw serveradres → tik op **Deel** → **Zet op beginscherm**.
- **Android (Chrome):** open uw serveradres → tik op **📲 Installeer app** rechtsonder (of menu ⋮ →
  **App installeren**).

Voor privacy bewaart de app geen klant- of personeelsgegevens offline op het toestel; zonder
verbinding ziet u een melding "Geen verbinding".

---

## 2. Android-app (APK) zonder Play Store

Bij elke wijziging in `clean-ai-office-pro/mobile/` bouwt GitHub automatisch een Android-app:

1. Ga op GitHub naar **Actions → Clean Office – Android-app** → de laatste groene run.
2. Download onderaan het artefact **clean-office-debug-apk** (zip met `app-debug.apk`).
3. Zet het bestand op uw telefoon en open het (sta "installeren uit onbekende bron" eenmalig toe).

Bij de eerste start vult u uw serveradres in (`https://…`). Wilt u het adres vast inbouwen, zet dan
op GitHub onder **Settings → Secrets and variables → Actions → Variables** de variabele
`APP_SERVER_URL` (bijv. `https://office.cleanschoonmaakbedrijf.nl`) en start de workflow opnieuw.

Dit is geschikt voor uzelf en uw kantoormedewerkers. Voor de Play Store is een ondertekende versie
nodig (hieronder).

---

## 3. Officieel in de Google Play Store en de Apple App Store

Het project in `mobile/` is een Capacitor-app (Android + iOS) met app-ID
`nl.cleanschoonmaakbedrijf.office`, naam **Clean Office**, logo en splash-scherm. U heeft wel zelf de
volgende accounts en stappen nodig. Die kan ik niet voor u aanmaken: ze vereisen uw identiteit,
betaling en akkoord met de voorwaarden.

### Kosten en accounts

| | Google Play | Apple App Store |
|---|---|---|
| Account | Google Play Console, **organisatieaccount** | Apple Developer Program, **organisatie** |
| Kosten | eenmalig **$ 25** | **€ 99 per jaar** |
| Nodig | D-U-N-S-nummer van Clean Schoonmaakbedrijf B.V., identiteitsverificatie | D-U-N-S-nummer (gratis aan te vragen via Apple), bevoegd tekenaar |
| Bouwen | kan via GitHub Actions (deze repository) | vereist een Mac met Xcode, of een macOS-buildservice |
| Doorlooptijd review | enkele uren tot dagen | 1–3 dagen |

### Google Play stap voor stap

1. Maak een uploadsleutel (eenmalig, op een eigen pc met Java):
   `keytool -genkeypair -v -keystore clean-office.jks -alias cleanoffice -keyalg RSA -keysize 2048 -validity 10000`
   Bewaar dit bestand en de wachtwoorden veilig (wachtwoordmanager). Zet het **nooit** in git.
2. Zet op GitHub (Settings → Secrets → Actions) de secrets:
   `ANDROID_KEYSTORE_BASE64` (uitvoer van `base64 -w0 clean-office.jks`), `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS` (`cleanoffice`) en `ANDROID_KEY_PASSWORD`.
3. Start **Actions → Clean Office – Android-app → Run workflow**. Het artefact **clean-office-release**
   bevat de `.aab` voor de Play Store.
4. Maak in de Play Console een app aan en upload de `.aab` eerst bij **Interne test** (alleen
   genodigden). Vul de verplichte gegevens in: privacybeleid-URL, gegevensveiligheid (de app geeft
   gegevens alleen door aan uw eigen server), contentrating en een testaccount voor de reviewer.
5. Kies daarna **Besloten** of **Productie**.

> Nieuwe persoonlijke ontwikkelaarsaccounts moeten eerst 14 dagen met minimaal 12 testers testen.
> Met een organisatieaccount geldt die eis niet. Kies daarom een organisatieaccount op naam van de B.V.

### Apple App Store stap voor stap

1. Vraag via developer.apple.com een D-U-N-S-nummer aan en schrijf de B.V. in voor het Apple
   Developer Program.
2. Op een Mac: `cd mobile && npm ci && npx cap sync ios && npx cap open ios`. Kies in Xcode uw team
   bij **Signing & Capabilities** en daarna **Product → Archive → Distribute App → App Store Connect**.
3. Test eerst via **TestFlight** (tot 10.000 testers, geen volledige review nodig voor intern testen).
4. Dien in voor review met een demo-account (bijvoorbeeld een demo-server met fictieve gegevens).

GitHub Actions controleert bij elke wijziging dat het iOS-project bouwt (**Clean Office – iOS-app**,
zonder ondertekening). Uploaden naar Apple vanuit GitHub kan later met een App Store Connect API-sleutel.

### Belangrijk: kans op afwijzing door Apple

Apple wijst apps af die "alleen een website in een app" zijn (richtlijn 4.2) en apps die alleen
voor één bedrijf bedoeld zijn (richtlijn 3.2). CLEAN AI OFFICE PRO is een intern bedrijfsprogramma.
De kans is daarom reëel dat Apple een openbare publicatie weigert. Voor dit soort interne apps zijn
de geschikte routes:

- **TestFlight** voor uzelf en het kantoorpersoneel (builds 90 dagen geldig, daarna nieuwe upload);
- **Apple Business Manager – Custom App**: privé gepubliceerd, alleen zichtbaar voor uw eigen
  organisatie. Hetzelfde developer-account; de app komt niet in de openbare App Store;
- of de **PWA** (manier 1), die zonder Apple-review werkt.

Google Play is soepeler. Gebruik ook daar bij voorkeur **interne test** of een **besloten track**
in plaats van een openbare vermelding, omdat de app zonder uw eigen inlog niets toont.

---

## Wat de app wel en niet doet

- Alle functies van de webversie: goedkeuringen, planning, chats met de agenten, facturen, offertes.
- Alle verbindingen gaan via https naar uw eigen server; onversleuteld http wordt geweigerd.
- Geen offline opslag van persoonsgegevens; geen back-up van app-gegevens naar Google (AVG).
- **Nog niet ingebouwd:** pushmeldingen op de telefoon (bijv. "nieuwe goedkeuring"). Dat vergt een
  Firebase-project (Android) en een Apple Push-sleutel. Dit kan later worden toegevoegd en maakt
  de app ook sterker bij de Apple-review.

## Voor ontwikkelaars

```
cd clean-ai-office-pro/mobile
npm ci                          # Node 24 vereist voor Capacitor 9
APP_SERVER_URL=https://office.uwdomein.nl npx cap sync
npx cap open android            # Android Studio
npx cap open ios                # Xcode (alleen op macOS)
python scripts/make_assets.py   # iconen en splash opnieuw maken uit het logo
```
