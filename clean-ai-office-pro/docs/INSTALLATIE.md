# Installatie en beheer

## Systeemeisen

- Windows 10 of 11 (64-bit), 8 GB RAM, 2 GB vrije schijfruimte
- Python 3.11 of nieuwer (3.12 aanbevolen)
- Node.js 20 of nieuwer (LTS)
- PostgreSQL 14 of nieuwer (16 aanbevolen)

Het installatieprogramma (`Installeren.bat`) controleert dit en biedt aan ontbrekende onderdelen te
installeren met **winget** (standaard aanwezig in Windows 10/11). Bij PostgreSQL vraagt de installer
van PostgreSQL zelf om een wachtwoord voor de gebruiker `postgres`; onthoud dat, `Installeren.bat`
vraagt er daarna om.

## Wat het installatieprogramma doet

1. Controleert/installeert Python, Node.js en PostgreSQL.
2. Maakt in PostgreSQL de gebruiker `cleanoffice` (willekeurig wachtwoord) en de database `cleanoffice`.
3. Schrijft `backend\.env` (op basis van `backend\.env.example`).
4. Maakt een Python-omgeving (`backend\.venv`) en installeert `requirements.txt`.
5. Installeert en bouwt de webinterface (`frontend`).
6. Maakt de tabellen aan, de AI-medewerkers, de eerste beheerder en (standaard) de demogegevens.
7. Zet een snelkoppeling op het bureaublad.

Het eerste wachtwoord staat in `backend\data\EERSTE_WACHTWOORD.txt`. Dat bestand verdwijnt zodra u
het wachtwoord wijzigt.

## Handmatige installatie (alternatief)

```bat
cd backend
py -3 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env      (vul DATABASE_URL in)
cd ..\frontend
npm ci
npm run build
```
Starten: `Start CLEAN AI OFFICE PRO.bat`, of in twee vensters:
`backend\.venv\Scripts\python -m uvicorn app.main:app --port 8000` en `cd frontend && npm run start`.

## Belangrijke instellingen (`backend\.env`)

| Instelling | Betekenis |
|---|---|
| `DRY_RUN` | `true` (standaard): externe acties worden gesimuleerd. Pas op `false` zetten als koppelingen getest zijn. |
| `SEED_DEMO_DATA` | `true`: fictieve demogegevens bij een lege database. Voor productie `false`. |
| `ENABLE_SCHEDULER` | Geplande taken aan/uit (managementoverzicht 08:00, back-up 02:15, ...). |
| `BRIEFING_HOUR` | Uur van het dagelijkse managementoverzicht (standaard 8). |
| `PUBLIC_URL` | Adres van de app; nodig voor Google/Microsoft-koppelingen. |
| `DATA_DIR` | Map voor documenten, uploads, sleutels en back-ups (standaard `backend\data`). |

De map `backend\data` bevat ook `secret.key` (versleuteling van API-sleutels) en `jwt.secret`
(inlogsessies). **Neem deze map mee in uw eigen back-up**; zonder `secret.key` zijn opgeslagen
API-sleutels niet meer te lezen.

## Geplande taken

| Tijd | Taak |
|---|---|
| elke minuut | AI-team: lopende doelen; nieuwe berichten en dagtaken alleen als Zelfstandig werken aan staat |
| dagelijks 08:00 | Managementoverzicht door de Directieassistent (dashboard + melding) |
| dagelijks 02:15 | Back-up (pg_dump; de laatste 30 worden bewaard) |
| elk uur | Systeemcontrole door de IT-beheerder |
| werkdagen 09:30 | Betalingsherinneringen voorstellen (ter goedkeuring) |
| dagelijks 07:30 | Kwaliteitshercontroles signaleren |
| elke 10 minuten | Inbox ophalen (alleen als Gmail of Outlook gekoppeld is) |
| donderdag 10:00 | Conceptplanning volgende week |

De taken lopen alleen terwijl het programma draait. Elke taak is ook handmatig te starten via
Systeem & logboek → Geplande taken.

## Back-ups en herstel

- Automatisch om 02:15, handmatig via Systeem & logboek of `scripts\backup-maken.bat`.
- Bestanden: `backend\data\backups\*.dump` (PostgreSQL custom format).
- Herstellen: `pg_restore --clean -U cleanoffice -d cleanoffice -h localhost <bestand>.dump`
- Kopieer back-ups regelmatig naar een externe schijf of cloudopslag.

## Bijwerken

1. Stop het programma. 2. Maak een back-up. 3. Vervang de programmabestanden (behoud `backend\.env`
en `backend\data`). 4. Voer `Installeren.bat` opnieuw uit.

Let op: de database-tabellen worden bij het starten aangemaakt (`create_all`). Nieuwe kolommen in
bestaande tabellen worden daarmee niet automatisch toegevoegd. Bij een toekomstige versie met
databasewijzigingen hoort een migratiescript (bijv. Alembic); dat is nog niet nodig in versie 1.0.

## Toegang vanaf telefoon of tablet

Standaard luistert de webinterface alleen op deze computer (`127.0.0.1`). Voor toegang vanaf het
eigen netwerk: verwijder `-H 127.0.0.1` in `Start CLEAN AI OFFICE PRO.bat`, sta poort 3000 toe in de
Windows-firewall en open `http://<computernaam>:3000`. Voor toegang van buitenaf: gebruik de
VPS-installatie met HTTPS (docs/VPS.md), zet het programma niet rechtstreeks open op internet.

## Problemen oplossen

- **Logbestanden:** `backend\data\backend.log` en `backend\data\frontend.log`.
- **"Kan niet inloggen op PostgreSQL":** controleer het wachtwoord van `postgres`, of dat de
  PostgreSQL-service draait (services.msc).
- **Poort bezet:** sluit andere programma's op poort 3000/8000 of stop een eerder gestarte versie.
- **Kaart toont geen achtergrond:** de kaarttegels komen van OpenStreetMap en vereisen internet.
