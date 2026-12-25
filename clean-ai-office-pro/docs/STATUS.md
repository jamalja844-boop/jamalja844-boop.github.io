# Eerlijk statusoverzicht (versie 1.6)

## Nieuw in 1.6: uren kiezen en downloaden (25-12-2026)

Meerkeuzefilters, vinkjes per regel, vijf rapporten, totalen en afwijkingen bij Inklokken & uren. Handleiding: [MEDEWERKERSPORTAAL.md](MEDEWERKERSPORTAAL.md).

**Getest:** 160 backendtests, waarvan 16 nieuw. Voor acht combinaties van filters zijn scherm, Excel en PDF vergeleken; LibreOffice rekende de Excelformules na.
In een echte browser: alle filters, downloads en rapporten op computerformaat, weergave op telefoon- en tabletformaat. Met 8.000 regels: Excel 1 seconde, PDF 15 seconden.

**Niet getest:** Microsoft Excel zelf, een echte telefoon en uw eigen urengegevens.

## Nieuw in 1.5: medewerkersportaal, inklokken en uren (25-12-2026)

Handleiding: [MEDEWERKERSPORTAAL.md](MEDEWERKERSPORTAAL.md).

**Getest:** 144 backendtests op SQLite en PostgreSQL, waarvan 8 nieuw (afscherming, dubbel inklokken, pauze, vergeten uit te klokken, middernacht, QR, verlof,
accounts); bijwerken vanaf 1.4.1 met 587 rijen gelijk; de hele route in een echte browser op telefoon- en computerformaat, inclusief het scannen van de geprinte
poster via een nagebootste camera.

**Niet getest:** een echte telefoon, echte gps en een server met https. De vertalingen zijn niet door een moedertaalspreker nagelezen.

**Bewust niet gebouwd:** inklokken zonder internet en NFC (dat zit in de aparte app), automatische herinneringen.

## Nieuw in 1.4: boekhouding, boekhoudkoppeling en Windows-programma's (24-12-2026)

Boekhoudmodule, koppelingen met acht boekhoudpakketten en een eigen API, boekhoudersportaal, tweestapsverificatie en beheer van
Windows-programma's op een VPS. Wat wel en niet is getest: [TESTRAPPORT-1.4.md](TESTRAPPORT-1.4.md).
Handleidingen: [BOEKHOUDING.md](BOEKHOUDING.md) en [WINDOWS-PROGRAMMAS.md](WINDOWS-PROGRAMMAS.md).

**Bewust niet gebouwd:** betaalbestanden (SEPA), CSV-afschriften, inlezen van UBL-facturen, afsluiten van boekperiodes, grootboek en jaarrekening.

## Nieuw in 1.3: AI-team en testomgeving (23-12-2026, fictieve gegevens)

**Getest:** 88 backendtests op PostgreSQL en op SQLite, 7 connectortests, 15 klikstappen in een echte browser op het
geïnstalleerde testpakket (desktop, tablet, mobiel, donker), een echte MCP-client die een doel start en resultaat inlevert.
Het installatiescript is volledig uitgevoerd met PowerShell op Linux; de testinstaller is onder Wine geïnstalleerd, bijgewerkt en verwijderd,
waarbij een nagebootste productiemap ongewijzigd bleef.

**Niet getest:** een echte Windows-pc, een echt ChatGPT-, Claude- of Ollama-account met het AI-team, echte e-mail en echte WhatsApp-berichten van Meta.

Zie [AI-TEAM.md](AI-TEAM.md) en [TESTOMGEVING.md](TESTOMGEVING.md).

## Versie 1.2

Getest op 20-12-2026 met fictieve gegevens: 54 geautomatiseerde backendtests op PostgreSQL en 6
connectortests (alle geslaagd), een echte MCP-client tegen de Clean Business MCP Server, een volledige
AI-opdracht via de wachtrij met een lokaal Ollama-model, alle 23 schermen in een echte browser geopend zonder fouten, en de kernstromen
(ziekmelding → vervanging → goedkeuring, e-mail → 7-staps offerteworkflow, chat met de agenten,
factuur maken → goedkeuren → versturen, offerte geaccepteerd → klant + factuur)
via de webinterface doorlopen.

## Werkt direct, zonder sleutels of koppelingen

- Inloggen, rollen en rechten, donkere/lichte modus, mobiel en desktop
- Digitaal kantoor met 12 AI-medewerkers, statussen (beschikbaar/bezig/wachtend/gereed), live voortgang
- Individuele chats en groepschat met doorverwijzing (regelgebaseerde opdrachten, zie voorbeelden per agent)
- Dagelijks managementoverzicht om 08:00 en taakverdeling door de Directieassistent
- Takenbeheer, agenda, meldingen, Goedkeuringscentrum, activiteitenlogboek
- Personeelsplanning: automatisch plannen, conflicten (dubbel, afwezig, beschikbaarheid, reistijd,
  contracturen), ziekmelding met vervangingsvoorstel, definitief maken via goedkeuring, WhatsApp-teksten
- Klantenbeheer: klanten, locaties, afspraken, werkprogramma's, contractwijziging via goedkeuring
- HR: dossiers (inzage gelogd), verlof/verzuim zonder medische gegevens, aflopende contracten,
  gewerkte en ontbrekende uren, werkinstructies in 5 talen (vaste teksten)
- Offertes: analyse van aanvraagtekst, calculatie met eigen tarieven, Word + PDF met logo,
  7-staps samenwerking, opvolgdatum, btw-controle (herinnering na 180 dagen)
- Klantenservice: e-mail handmatig invoeren/doorsturen, categorie/spoed/klacht, conceptantwoord NL/EN,
  klachtregistratie met hercontrole, prompt-injectiedetectie
- Administratie: weekbriefjes, gepland vs. gewerkt, factureerbare uren, maandrapport, Excel-export, salarisindicatie
- Kwaliteit: checklists, controles met technische foto-controle (scherpte/belichting), klachten, terugkerende problemen
- Sales: CRM, ontdubbeling, toestemmingscontrole, voorstellen via goedkeuring, aanbestedingen handmatig of via RSS
- Marketing: posts, maandplanning, SEO-teksten, concurrentieanalyse (leest openbare homepage)
- **Facturatie (versie 1.1):** factuur maken voor een bestaande of nieuwe klant met vrije regels
  (21/9/0% btw), conceptfacturen uit goedgekeurde uren per maand, offerte geaccepteerd → klant +
  locatie + conceptfactuur, PDF met logo en verplichte gegevens (KvK, btw-id, IBAN), doorlopende
  nummering, creditfactuur, versturen per e-mail **alleen na goedkeuring** (zonder KvK/btw/IBAN
  geblokkeerd)
- **Mobiel (versie 1.1):** installeerbaar als app vanuit de browser (iPhone en Android)
- Debiteuren: ouderdomsanalyse, herinneringen (3 niveaus) via goedkeuring, betalingen koppelen, CAMT.053-import
- Projectmanager: contractcontrole en rendement per locatie
- IT: systeemcontrole, back-ups (pg_dump), websitecontrole, geplande taken
- Kosten per agent (registratie; € 0 zolang er geen AI-provider is gekoppeld)
- Alle externe acties worden gesimuleerd en gelogd (DRY_RUN)
- **AI-koppelingen (versie 1.2), zie [AI-KOPPELINGEN.md](AI-KOPPELINGEN.md):** AI-chat (typen of
  spreken) met wachtrij en "AI tijdelijk offline", Clean Business MCP Server (21 functies, rechten per
  functie/medewerker/gebruiker in de backend), CleanAIConnector met koppelcode, Ollama volledig
  automatisch getest. Werkt zonder OpenAI- of Anthropic-API-sleutel
- 13e AI-medewerker: Facturatiemedewerker (Femke)

## Werkt met internet (geen sleutel nodig)

- Adres → kaartpositie via PDOK Locatieserver
- Kaartachtergrond via OpenStreetMap (in de testomgeving geblokkeerd, dus niet zichtbaar getest; de
  markeringen zelf werken)
- Websitecontrole van cleanschoonmaakbedrijf.nl, concurrentieanalyse, RSS-feeds

## Gebouwd, maar heeft een koppeling of API-sleutel nodig (niet getest tegen de echte dienst)

| Functie | Nodig |
|---|---|
| E-mail versturen en inbox ophalen | Gmail (Google OAuth-client) of Outlook (Microsoft Entra-app) |
| Agenda-afspraken synchroniseren | Google Calendar of Outlook |
| Bestanden naar de cloud | Google Drive of OneDrive (Excel-koppeling) |
| WhatsApp-berichten | Meta WhatsApp Cloud API-token + phone number ID; voor berichten buiten het 24-uursvenster een goedgekeurde template (nog niet ingebouwd) |
| Website-teksten plaatsen | WordPress-applicatiewachtwoord |
| Social media publiceren | Metricool-abonnement met API; **endpoints niet geverifieerd** |
| Vrije gesprekken, vertalen, betere teksten | Optioneel OpenAI- of Claude-sleutel, of lokaal Ollama |
| AI-chat automatisch via Codex | ChatGPT-abonnement (Plus/Pro/Business/Edu/Enterprise) + Codex CLI aangemeld op de pc. **Niet getest met een echt account** |
| Claude met uw bedrijfsgegevens | Claude-abonnement; u werkt zelf in Claude Desktop of Claude Code (MCP). Automatisch aanroepen is niet toegestaan door Anthropic |
| CleanBusinessPRO_Setup.exe / CleanAIConnector.exe | Gebouwd in GitHub Actions (Windows); niet ondertekend (SmartScreen-waarschuwing) en niet op een echte Windows-pc geïnstalleerd |
| Inhoudelijke foto-analyse (vuil, vlekken) | OpenAI- of Claude-sleutel (vision) |
| Werkinstructies met eigen tekst vertalen | Taalmodel (OpenAI/Claude/Ollama) |
| Facturen echt per e-mail versturen | Gmail of Outlook gekoppeld + `DRY_RUN=false` (zonder koppeling: gesimuleerd) |
| App op telefoon buiten kantoor | Server bereikbaar via https (VPS, zie VPS.md) |
| App in Google Play | Play Console-organisatieaccount ($ 25) + ondertekeningssleutel als GitHub-secret |
| App in Apple App Store | Apple Developer Program (€ 99/jaar), Mac met Xcode; openbare publicatie kan door Apple worden geweigerd (interne bedrijfsapp), TestFlight of Custom App werkt wel. Zie MOBIEL.md |

De code voor deze koppelingen gebruikt de officiële API's, maar is in deze omgeving alleen in
simulatiemodus getest: er waren geen echte accounts of sleutels beschikbaar. Test elke koppeling
eerst met **Verbinding testen** en een proefbericht naar uzelf voordat u `DRY_RUN=false` zet.

## Bewust niet gebouwd of beperkt

- **Betalingen uitvoeren:** nooit. Alleen registratie en koppeling van ontvangen betalingen.
- **Automatische campagnes of ongevraagde reclame:** nooit; elk voorstel vergt goedkeuring.
- **Bankkoppeling (PSD2):** niet ingebouwd; gebruik CAMT.053-export van uw bank.
- **Facturen:** het platform maakt en verstuurt facturen (zie hierboven), maar is geen volledig
  boekhoudpakket: geen grootboek en geen verzending van de btw-aangifte. Koppel daarvoor uw boekhoudpakket (versie 1.4).
- **E-facturatie (UBL/Peppol):** nog niet ingebouwd; facturen gaan als PDF per e-mail.
- **TenderNed:** geen officiële open API-koppeling; gebruik een RSS-feed of voer handmatig in.
- **Databasemigraties:** tabellen worden automatisch aangemaakt; nieuwe kolommen (zoals voor facturen
  in versie 1.1) worden bij het starten automatisch toegevoegd aan een bestaande database.
- **Windows-installer en Docker:** de scripts zijn geschreven en gecontroleerd, maar niet op een
  echte Windows-pc of VPS uitgevoerd (de ontwikkelomgeving is Linux zonder Docker-daemon).
  Meld eventuele problemen; de handmatige stappen staan in INSTALLATIE.md.
