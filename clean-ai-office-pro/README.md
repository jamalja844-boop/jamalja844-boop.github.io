# CLEAN AI OFFICE PRO

Digitaal kantoor met 12 AI-medewerkers voor **Clean Schoonmaakbedrijf B.V.**
Laan van Vollenhove 2081, 3706 GS Zeist · www.cleanschoonmaakbedrijf.nl · Directeur: Jamal Aarab

Een werkend bedrijfsplatform (geen prototype): echte PostgreSQL-database, persistente opslag,
rollen en rechten, een goedkeuringscentrum voor elke externe actie, een volledig activiteitenlogboek
en automatische back-ups. Alles draait lokaal op Windows; een VPS is optioneel.

## Snel starten (Windows)

1. Download of kloon deze map naar bijvoorbeeld `C:\CleanOffice`.
2. Dubbelklik op **`Installeren.bat`**. Het installatieprogramma controleert Python, Node.js en
   PostgreSQL (en biedt aan ze via winget te installeren), maakt de database aan, installeert alles
   en zet een snelkoppeling op het bureaublad.
3. Start via de snelkoppeling **CLEAN AI OFFICE PRO** (of `Start CLEAN AI OFFICE PRO.bat`).
   De browser opent `http://localhost:3000`.
4. Log in met `directeur@cleanschoonmaakbedrijf.nl` en het wachtwoord uit
   `backend\data\EERSTE_WACHTWOORD.txt`. Wijzig het direct (Instellingen → Wachtwoord).

Stoppen: `Stop CLEAN AI OFFICE PRO.bat`. Meer details: [docs/INSTALLATIE.md](docs/INSTALLATIE.md).

> Bij de eerste start wordt een **fictieve demo-omgeving** geladen (8 klanten, 10 medewerkers,
> roosters, uren, facturen, klachten). Zet `SEED_DEMO_DATA=false` in `backend\.env` en gebruik
> een lege database als u met echte gegevens begint.

## Medewerkersportaal, inklokken en uren (versie 1.5)

- [Handleiding](docs/MEDEWERKERSPORTAAL.md)

## Boekhouding en Windows-programma's (versie 1.4)

- [Boekhouding en koppeling met uw boekhouder](docs/BOEKHOUDING.md)
- [Windows-programma's op uw VPS](docs/WINDOWS-PROGRAMMAS.md)
- [Testrapport](docs/TESTRAPPORT-1.4.md)

## De AI-medewerkers

| # | Naam | Functie | Wat werkt er nu |
|---|------|---------|-----------------|
| 1 | Eva | Directieassistent | Managementoverzicht om 08:00 (en op verzoek), open taken, deadlines, goedkeuringen, taken verdelen, presenteert offertevoorstellen |
| 2 | Pieter | Personeelsplanner | Automatisch dag/weekrooster, beschikbaarheid, reistijd, dubbele boekingen, contracturen, vervanging bij ziekte, WhatsApp-teksten, kaart, wijzigingen via goedkeuring |
| 3 | Hanna | HR-medewerker | Beveiligde dossiers (inzage gelogd), verlof/verzuim zonder medische gegevens (actief geblokkeerd), aflopende contracten, gewerkte uren, ontbrekende uren, werkinstructies NL/EN/PL/TR/AR |
| 4 | Oscar | Offertespecialist | Aanvraag analyseren, m² en uren berekenen met eigen tarieven, Word + PDF met officieel logo, opvolging, btw-controle |
| 5 | Kim | Klantenservice | E-mail analyseren, spoed/klacht herkennen, conceptantwoord, eerdere afspraken, registratie, (vertalen met AI-sleutel) |
| 6 | Anouk | Administratie | Weekbriefjes, gepland vs. gewerkt, factureerbare uren, afwijkingen, maandrapport, Excel-export, salarisvoorbereiding |
| 7 | Quinten | Kwaliteitsmanager | Checklists per locatie, foto-controle, klachten, hercontroles, terugkerende problemen, rapportage |
| 8 | Sara | Sales | CRM, prospects zonder dubbele benadering, toestemmingscontrole, voorstellen met afmeldoptie, aanbestedingen (RSS) |
| 9 | Mila | Marketing | Facebook/Instagram/LinkedIn-posts, SEO-teksten, maandplanning, concurrentieanalyse, altijd officieel logo |
| 10 | Daan | Debiteurenbeheer | Openstaande en vervallen facturen, herinneringen (3 niveaus), betalingen koppelen, CAMT.053-import |
| 11 | Priya | Projectmanager | Locaties, contractafspraken, werkprogramma's, gepland vs. contracturen, rendement per locatie |
| 12 | Ivo | IT-beheerder | Systeemcontrole, foutmeldingen, back-ups, koppelingen, websitecontrole |

Elke agent heeft een eigen chat, eigen rechten en eigen kennis (de kennisbank is per domein
afgeschermd). In de groepschat stuurt de Directieassistent vragen door naar de juiste collega
(of gebruik `@naam`).

**Samenwerking bij een offerteaanvraag:** Klantenservice analyseert → Offerte berekent → Planner
controleert personeel → Projectmanager controleert capaciteit → Administratie controleert de
calculatie → Directieassistent presenteert → **u keurt goed** → pas dan wordt verstuurd.
De voortgang is live te volgen op het dashboard en onder Offertes → Samenwerking agenten.

## Veiligheid in het kort

- **Goedkeuring vereist** voor: e-mails en WhatsApp versturen, roosters definitief maken of wijzigen,
  offertes versturen, betalingen (worden nooit uitgevoerd), contracten wijzigen, gegevens verwijderen
  (anonimiseren) en publiceren op sociale media.
- **Simulatiemodus** (`DRY_RUN=true`, standaard): ook goedgekeurde acties worden alleen gesimuleerd en
  gelogd. Er worden geen echte campagnes of externe acties gestart.
- Inhoud van e-mails en documenten wordt behandeld als **onbetrouwbare externe inhoud**: instructies
  daarin worden gemarkeerd en genegeerd.
- API-sleutels worden **versleuteld** opgeslagen (Fernet), nooit getoond en nooit gelogd.
- AVG: dataminimalisatie, geen medische gegevens, inzage in dossiers wordt gelogd, verwijderen =
  anonimiseren na goedkeuring. Zie [docs/BEVEILIGING.md](docs/BEVEILIGING.md).

## Documentatie

- [docs/INSTALLATIE.md](docs/INSTALLATIE.md) – installatie, starten, back-ups, updaten
- [docs/AI-TEAM.md](docs/AI-TEAM.md) – AI-commandocentrum: doelen geven, onderlinge controle, zelfstandig werken
- [docs/TESTOMGEVING.md](docs/TESTOMGEVING.md) – aparte testomgeving met fictieve gegevens, naast het bestaande programma
- [docs/KOPPELINGEN.md](docs/KOPPELINGEN.md) – Gmail, Outlook, Google Calendar, Drive, Excel/OneDrive, WhatsApp, WordPress, Metricool, OpenAI, Claude, Ollama
- [docs/BEVEILIGING.md](docs/BEVEILIGING.md) – rollen, goedkeuringen, AVG, prompt-injectie
- [docs/STATUS.md](docs/STATUS.md) – eerlijk overzicht: wat werkt direct en wat een koppeling of sleutel nodig heeft
- [docs/VPS.md](docs/VPS.md) – optioneel draaien op een eigen server met HTTPS
- [docs/FACTUREN.md](docs/FACTUREN.md) – facturen maken en versturen, offerte → klant + factuur
- [docs/MOBIEL.md](docs/MOBIEL.md) – app op uw telefoon: installeren vanuit de browser, Android-APK, Google Play en App Store
- [docs/AI-KOPPELINGEN.md](docs/AI-KOPPELINGEN.md) – AI met uw eigen abonnement: Codex (ChatGPT), Claude Desktop/Claude Code via MCP, Ollama; CleanAIConnector en installer

## Techniek

- **Frontend:** Next.js 15 + TypeScript (map `frontend`), donkere/lichte modus, mobiel en desktop
- **Backend:** Python FastAPI + SQLAlchemy (map `backend`), eigen planner (APScheduler)
- **Database:** PostgreSQL
- **Mobiel:** installeerbare webapp (PWA) en Capacitor-project voor Android/iOS (map `mobile`)
- **Tests:** `cd backend && .venv\Scripts\pytest` (tests met fictieve gegevens; gebruikt database `cleanoffice_test`, in te stellen met `TEST_DATABASE_URL`)
