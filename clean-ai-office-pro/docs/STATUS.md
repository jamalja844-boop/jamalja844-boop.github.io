# Eerlijk statusoverzicht (versie 1.0)

Getest op 20-12-2026 met fictieve gegevens: 40 geautomatiseerde backendtests op PostgreSQL (alle
geslaagd), alle 21 schermen in een echte browser geopend zonder fouten, en de kernstromen
(ziekmelding → vervanging → goedkeuring, e-mail → 7-staps offerteworkflow, chat met de agenten)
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
- Debiteuren: ouderdomsanalyse, herinneringen (3 niveaus) via goedkeuring, betalingen koppelen, CAMT.053-import
- Projectmanager: contractcontrole en rendement per locatie
- IT: systeemcontrole, back-ups (pg_dump), websitecontrole, geplande taken
- Kosten per agent (registratie; € 0 zolang er geen AI-provider is gekoppeld)
- Alle externe acties worden gesimuleerd en gelogd (DRY_RUN)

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
| Vrije gesprekken, vertalen, betere teksten | OpenAI- of Claude-sleutel, of lokaal Ollama |
| Inhoudelijke foto-analyse (vuil, vlekken) | OpenAI- of Claude-sleutel (vision) |
| Werkinstructies met eigen tekst vertalen | Taalmodel (OpenAI/Claude/Ollama) |

De code voor deze koppelingen gebruikt de officiële API's, maar is in deze omgeving alleen in
simulatiemodus getest: er waren geen echte accounts of sleutels beschikbaar. Test elke koppeling
eerst met **Verbinding testen** en een proefbericht naar uzelf voordat u `DRY_RUN=false` zet.

## Bewust niet gebouwd of beperkt

- **Betalingen uitvoeren:** nooit. Alleen registratie en koppeling van ontvangen betalingen.
- **Automatische campagnes of ongevraagde reclame:** nooit; elk voorstel vergt goedkeuring.
- **Bankkoppeling (PSD2):** niet ingebouwd; gebruik CAMT.053-export van uw bank.
- **Facturen aanmaken/versturen:** de demo bevat facturen; aanmaken gebeurt in uw boekhoudpakket.
  Het platform levert de factureerbare uren en de Excel-export daarvoor.
- **TenderNed:** geen officiële open API-koppeling; gebruik een RSS-feed of voer handmatig in.
- **Databasemigraties:** tabellen worden automatisch aangemaakt; bij toekomstige schemawijzigingen
  is een migratiescript nodig.
- **Windows-installer en Docker:** de scripts zijn geschreven en gecontroleerd, maar niet op een
  echte Windows-pc of VPS uitgevoerd (de ontwikkelomgeving is Linux zonder Docker-daemon).
  Meld eventuele problemen; de handmatige stappen staan in INSTALLATIE.md.
