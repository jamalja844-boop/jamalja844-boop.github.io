# Clean Outreach

AI-acquisitie voor **Clean Schoonmaakbedrijf B.V.**: zoekt zakelijke klanten, leest hun website, schrijft per bedrijf een persoonlijke e-mail, sorteert antwoorden en verstuurt **pas na jouw akkoord**.

De app werkt via **Claude Code** met je **Claude Pro/Max-abonnement**. Er is **geen API key** nodig en er zijn geen API-kosten. Een eventuele `ANTHROPIC_API_KEY` op je pc wordt bewust genegeerd.

## Installatie (Windows, eenmalig)

1. **Claude Code installeren.** Open PowerShell en voer uit:
   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```
2. **Inloggen.** Typ `claude` in PowerShell en kies **Claude account with subscription**. Log in met je Claude-account en sluit daarna af met `/exit`.
3. **Installeren.** Dubbelklik op `CleanOutreach-Setup-1.0.0.exe`. Je hebt geen beheerdersrechten nodig. De installer:
   - zet de app in `%LOCALAPPDATA%\Programs\CleanOutreach`;
   - maakt snelkoppelingen met het Clean-logo in het Startmenu en (als je dat kiest) op het bureaublad;
   - installeert Claude Code automatisch als het nog niet op je pc staat;
   - voegt de app toe aan *Apps & onderdelen*, zodat je hem daar weer kunt verwijderen.
     Je klanten, e-mails en instellingen blijven daarbij bewaard.
4. **Starten.** Gebruik de snelkoppeling **Clean Outreach**. De app opent in je browser op `http://127.0.0.1:5555`.

Windows SmartScreen kan een melding geven, omdat de installer niet digitaal ondertekend is. Kies dan *Meer info → Toch uitvoeren*.

## De 8 stappen

| # | Stap | Wat er gebeurt |
|---|------|----------------|
| 1 | Brief | Claude leest cleanschoonmaakbedrijf.nl en maakt een salesbrief (diensten, USP's, doelgroepen, tone of voice). |
| 2 | Zoeken | Je zoekt bedrijven per plaats en branche op een kaart (OpenStreetMap, gratis). |
| 3 | Lezen | Claude leest elke website: samenvatting, signalen, aanknopingspunt, score en e-mailadres. |
| 4 | E-mail | Claude schrijft per bedrijf een persoonlijke e-mail. Er gaat nooit twee keer dezelfde tekst uit. |
| 5 | Antwoorden | Via IMAP worden antwoorden gelezen en gelabeld (geïnteresseerd, later, vraag, afmelden), met een conceptantwoord. |
| 6 | Dashboard | Je ziet hier de cijfers, de activiteit van de afgelopen 14 dagen en het logboek. |
| 7 | Loop | De autopilot draait elke 15 minuten en bepaalt zelf de volgende stap. |
| 8 | Akkoord | Niets wordt verstuurd zonder jouw klik. Afmeldingen worden automatisch gerespecteerd. |

## E-mail instellen

Ga naar **Instellingen → E-mail** en vul de SMTP- en IMAP-gegevens van `info@cleanschoonmaakbedrijf.nl` in. Je hosting- of mailprovider kan je die gegevens geven. Gebruik je Gmail of Outlook met tweestapsverificatie? Gebruik dan een app-wachtwoord. Klik daarna op **Verbinding testen**.

## Gegevens en privacy

- Alles wordt lokaal opgeslagen in `%APPDATA%\CleanOutreach\data.json`, ook de wachtwoorden. Er draait geen server in de cloud.
- De app is alleen bereikbaar vanaf je eigen pc (127.0.0.1).
- Elke e-mail krijgt een afmeldregel en een `List-Unsubscribe`-header. Wie "afmelden" antwoordt, wordt automatisch uitgesloten.
- Je kunt daglimieten instellen voor het aantal concepten en het aantal verzonden e-mails.

## Ontwikkelen en bouwen

```bash
npm install
npm start               # draait op http://127.0.0.1:5555
npm run brand           # icoon + installer-afbeeldingen uit build/logo.png
npm run build:win       # → dist/CleanOutreach.exe (met Clean-icoon)
npm run build:installer # → dist/CleanOutreach-Setup-1.0.0.exe (vereist NSIS/makensis)
```
