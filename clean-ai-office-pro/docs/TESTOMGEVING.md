# Testomgeving

Een aparte kopie van CLEAN BUSINESS PRO met fictieve klanten, medewerkers en facturen.
**Uw bestaande programma en database worden niet gebruikt.** Rechtsboven staat altijd de paarse badge TESTOMGEVING.

| | Bestaand programma | Testomgeving |
|---|---|---|
| Map | `Programs\CleanBusinessPRO` | `Programs\CleanBusinessPRO-Test` |
| Adres | http://localhost:3000 | http://localhost:3100 |
| Database | PostgreSQL | eigen SQLite-bestand `backend\proefdata\proef.db` |
| Versturen | volgens uw instelling | altijd gesimuleerd, niet uit te zetten |
| AI-koppeling | `clean_business` | `clean_business_test` |

## Installeren (Windows 10/11)

1. Dubbelklik op `CleanBusinessPRO_Test_Setup.exe`. Het bestand is niet ondertekend: kies bij SmartScreen **Meer informatie → Toch uitvoeren**.
2. Een tweede venster bouwt de testomgeving af (enkele minuten, internet nodig). Ontbreken Python of Node.js, dan vraagt het of die gratis mogen worden geïnstalleerd.
3. Dat venster toont uw inlognaam en wachtwoord. Ze staan ook in `backend\proefdata\EERSTE_WACHTWOORD.txt`.
4. Start via de snelkoppeling **CLEAN BUSINESS PRO - TESTOMGEVING**.

Zonder Setup.exe: pak de broncode uit en dubbelklik op `TESTOMGEVING installeren.bat`.

## Proberen

1. Open **AI-commandocentrum**. Binnen een minuut pakt het team drie fictieve klantberichten op.
2. Klik op **Maandafsluiting → Bekijk verdeling → Geef opdracht**.
3. Vraag een offerte zonder aantal keren per week: het team stelt u een vraag.
4. Keur iets goed en wijs iets af. Goedgekeurde berichten worden alleen gesimuleerd.

## Codex, Claude of Ollama koppelen

Maak in de testomgeving bij Beheer → AI-koppelingen een koppelcode. Start **AI-koppeling** in het startmenu (map van de testomgeving) en vul de code in.
Deze koppeling staat los van die van uw bestaande programma.

## Stoppen, opnieuw beginnen, verwijderen

- Stoppen: startmenu → Stoppen.
- Opnieuw beginnen: stoppen, map `backend\proefdata` verwijderen en `TESTOMGEVING installeren.bat` opnieuw starten.
- Verwijderen: Windows-instellingen → Apps. U kiest of de testgegevens ook weg mogen.

Start het niet? Bekijk `backend\proefdata\backend.log` en `frontend.log`.
