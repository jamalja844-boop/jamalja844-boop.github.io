# Installatie – CLEAN SMTP PRO

De applicatie bestaat uit één server (Python + PostgreSQL) die de webinterface, de API, de wachtrij en de openbare
afmeldpagina levert. Alle onderdelen zijn gratis en open source. Er worden geen betaalde diensten gebruikt of
automatisch aangezet.

## 1. Windows 10/11 (kantoor-pc als server)

1. Start `CleanSMTP_PRO_Setup.exe` (geen beheerdersrechten nodig). Windows kan een SmartScreen-melding tonen
   omdat het bestand niet is ondertekend: kies *Meer informatie → Toch uitvoeren*.
2. Het installatievenster controleert Python 3.11+ en PostgreSQL 16 en installeert ze **alleen na uw "j"** via winget,
   vraagt het wachtwoord van de PostgreSQL-beheerder `postgres`, maakt de eigen database `clean_smtp` met een
   willekeurig wachtwoord (in `backend\.env`) en maakt de tabellen en de eerste eigenaar aan.
3. Start via het bureaublad **CLEAN SMTP PRO**. De browser opent `http://localhost:8110`.
4. Eerste aanmelding: gegevens staan in `backend\data\EERSTE_WACHTWOORD.txt`. Wijzig het wachtwoord direct,
   stel tweestapsverificatie in en verwijder daarna dat bestand.

Zonder Setup.exe: pak `CleanSMTP_PRO.zip` uit en dubbelklik `Installeren.bat`.
Bijwerken: nieuwe Setup.exe uitvoeren; `backend\.env`, `backend\data` en de database blijven behouden.

**Let op:** de afmeldlink in campagnes moet voor ontvangers bereikbaar zijn. Een kantoor-pc is dat meestal niet.
Gebruik voor nieuwsbrieven daarom een server met internetadres (hoofdstuk 2) en zet `PUBLIC_URL` in `backend/.env`
op dat adres. Zolang `PUBLIC_URL` naar `localhost` wijst, toont *Status* een waarschuwing.

## 2. Ubuntu/Debian-server of VPS

```bash
unzip CleanSMTP_PRO.zip && cd CleanSMTP_PRO
sudo PUBLIC_URL=https://mail-app.uwdomein.nl bash scripts/install-linux.sh
```
Het script installeert Python en PostgreSQL (apt), maakt database en `.env`, en een systemd-dienst `clean_smtp`
op 127.0.0.1:8110. Zet er een HTTPS-proxy voor, bijvoorbeeld Caddy (gratis certificaat van Let's Encrypt):

```
mail-app.uwdomein.nl {
    reverse_proxy 127.0.0.1:8110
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
cp backend/.env.example backend/.env    # vul het wachtwoord in bij DATABASE_URL en zet PUBLIC_URL
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.manage init-db       # of: psql -U clean_smtp -d clean_smtp -f ../database/schema.sql
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8110
```

## 5. Eerste inrichting

1. *Accounts → Nieuw account*: host, poort (587 + STARTTLS of 465 + SSL), gebruikersnaam, wachtwoord, afzender,
   limieten. Klik **Verbinding testen** en daarna **Testmail** naar uw eigen adres.
2. *Domeinen → Nieuw domein*: vul `cleanschoonmaakbedrijf.nl` in, klik **Controleren** en zet de getoonde
   SPF-, DKIM- en DMARC-records bij uw domeinbeheerder. Zet DKIM-ondertekening pas aan als de controle groen is.
3. *Beheer → Verzending*: kies het account voor transactionele mail, de wachttijden en eventueel het vier-ogenprincipe.
4. *Beheer → Afzender*: controleer de voettekst met bedrijfsgegevens en de afmeldtekst.

## 6. Telefoons

- **Browser/PWA**: open het serveradres en kies *Toevoegen aan beginscherm*.
- **Android-app**: debug-APK uit GitHub Actions (artefact *CleanSMTP_PRO-android-apk*); voor de Play Store zelf ondertekenen.
- **iOS-app**: open `web/ios/App/App.xcodeproj` in Xcode op een Mac en kies uw team (Apple Developer-account nodig).
- Bij de eerste start vraagt de app het serveradres. Gebruik buiten het eigen netwerk altijd HTTPS.

## 7. Back-up en herstel

- Automatisch: dagelijks om 02:00 (instelbaar), laatste 14 bewaard in `backend/data/backups`.
- Handmatig: *Beheer → Back-ups* of `Backup maken.bat` / `python -m app.manage backup`.
- Herstellen: *Beheer → Back-ups → Herstellen* of `python -m app.manage restore <zip>`.
- **Bewaar `backend/data/secret.key` apart en veilig**: zonder deze sleutel zijn SMTP-wachtwoorden, DKIM-sleutels en
  webhookgeheimen in een back-up niet te lezen. De sleutel zit bewust niet in de back-up.

## 8. Koppelingen met de andere apps

Maak in SMTP PRO *Beheer → API-sleutels* per app een sleutel met alleen de rechten `verzenden` (en eventueel
`statistieken:lezen`). Vul in CLEAN TIJDREGISTRATIE PRO, CLEAN RITTENREGISTRATIE PRO of CLEAN BUSINESS PRO bij
*Instellingen → E-mail* in: `route = smtp_pro`, het adres van SMTP PRO (bv. `http://kantoor-pc:8110`) en de sleutel.
Goedgekeurde rapporten worden dan via SMTP PRO verzonden en verschijnen in *Berichten*.
De API-documentatie staat op `/api/docs`.
