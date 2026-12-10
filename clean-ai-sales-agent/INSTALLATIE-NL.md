# Clean AI Sales Agent

AI-salesplatform voor **Clean Schoonmaakbedrijf B.V.** (Zeist), gebouwd op het open-source project
[Sellbird](https://github.com/ethanplusai/sellbird) (AGPL-3.0). Het vindt passende zakelijke klanten,
controleert hun gegevens, schrijft persoonlijke Nederlandse acquisitiemails, leest de reacties, herkent
offerteaanvragen en bereidt afspraken voor. **Er gaat nooit een e-mail weg zonder uw goedkeuring.**

## Wat het doet

| Onderdeel | Waar |
|---|---|
| Bedrijven zoeken in heel Nederland (gratis via OpenStreetMap; betaalde bronnen alleen met uw akkoord) | Uitgaand → Bedrijven zoeken |
| Contactpersonen en e-mailadressen vinden en controleren; dubbele en ongeldige contacten eruit | Personen, Clean → Privacy |
| Relevantiescore per bedrijf (branche, plaats, signalen) | Personen → Bedrijven |
| Persoonlijke Nederlandse e-mails in de u-vorm, reeks van 3 | Uitgaand → Wacht op u |
| Gmail / Google Workspace en Outlook / Microsoft 365 koppelen | Instellen → Mailboxen |
| Reacties analyseren, conceptantwoord klaarzetten, afmeldingen direct verwerken | Uitgaand → Reacties |
| Offerteaanvragen herkennen (nooit een prijs noemen, altijd een gratis locatiebezoek voorstellen) | Clean → Offerteaanvragen |
| Afspraken voorbereiden (briefing met schouw-checklist) | Clean → Afspraken, of `sellbird briefing` |
| CRM: fasen, waarde, volgende stap, historie | Personen |
| Excel- en CSV-import en -export | Clean → Excel en CSV |
| Dagrapport (ook als bestand in `data\rapporten`) | Clean → Dagrapport |
| Dagelijkse automatische back-up (laatste 30 bewaard, in `data\backups`) | Clean → Back-ups |
| Koppeling met Claude Code / Codex via MCP | Instellen → Uw AI-assistent |

## Wat u nodig hebt

* Windows 10 of 11 en een browser (Edge, Chrome of Firefox)
* Python 3.11 of nieuwer (het installatieprogramma helpt u daarbij)
* Een Claude-abonnement (Pro of Max) met **Claude Code**: dat is de AI-motor. Er komen geen extra API-kosten bij.
* Een mailbox om vanaf te verzenden. Advies: een apart domein voor acquisitie, zodat uw hoofdadres nooit op een spamlijst komt.
* Aanbevolen: een gratis sleutel van een e-mailverificatiedienst (bijv. Reoon, 600 gratis controles per maand).
  Zonder verificatie blijft een gevonden adres een "gok" en wordt het **nooit** gemaild.

## Installeren (eenmalig)

1. Download deze map (of `git clone` de repository) naar bijvoorbeeld `C:\Clean\`.
2. Dubbelklik op **`Installeren.bat`**. Het script controleert Python, installeert alle onderdelen, zet de
   Clean-instellingen klaar en maakt een snelkoppeling op het bureaublad.
3. Installeer Claude Code als het script daarom vraagt:
   ```
   npm install -g @anthropic-ai/claude-code
   claude login
   ```
4. Open `sellbird.local.yaml` in Kladblok en vul bij `persona: name:` uw naam in en bij
   `meeting_owner:` wie de locatiebezoeken doet.

## Starten

Dubbelklik op **`Starten.bat`** (of de snelkoppeling **Clean AI Sales Agent**).

* Het dashboard opent in uw browser via een privélink. Deel die link met niemand.
* De motor draait in een geminimaliseerd venster en start zichzelf opnieuw na een storing.
* Sluit beide vensters om te stoppen. De knop **Al het verzenden pauzeren** stopt direct alle uitgaande mail.

## Eerste instellingen in het dashboard

1. **Instellen → Mailboxen**: koppel Gmail of Microsoft 365. Beide werken met de officiële OAuth-login van
   Google/Microsoft (zie `docs/microsoft365.md`; voor Gmail een eigen OAuth-client in Google Cloud).
2. **Instellen → Verzenden en sleutels**: vul de sleutel van uw verificatiedienst in. Sleutels blijven op uw computer.
3. **Instellen → Signalen**: bevestig welke signalen een goede klant kenmerken (de gratis signalen kosten niets).
4. **Uitgaand → Bedrijven zoeken**: start een zoekopdracht. OpenStreetMap is gratis.

## Uw dagelijkse routine (± 10 minuten)

1. **Vandaag**: wat op u wacht.
2. **Uitgaand → Wacht op u**: lees elke e-mail, pas aan waar nodig, keur goed of wijs af.
3. **Clean → Wacht op juridische grondslag**: zie hieronder.
4. **Clean → Offerteaanvragen**: bel of mail deze mensen zelf; de agent noemt nooit een prijs.

## Wetgeving: zo is het geregeld

* **Telecommunicatiewet art. 11.7**: ongevraagde commerciële e-mail aan een *natuurlijk persoon*
  (ook een eenmanszaak, v.o.f., c.v. of maatschap) mag alleen met **vooraf gegeven toestemming**. Aan een
  *rechtspersoon* (B.V., N.V., stichting, vereniging, VvE) mag het met een duidelijke afmeldmogelijkheid.
* De agent herkent de rechtsvorm aan de bedrijfsnaam. Is die onduidelijk, dan wacht de e-mail bij
  **Clean → Wacht op juridische grondslag** tot u zelf de grondslag vastlegt. Doe dat alleen als u het zeker weet.
* Acquisitiemail gaat **altijd** pas weg na uw eigen goedkeuring, ook als de automatische piloot aan staat.
* Elke acquisitiemail bevat uw bedrijfsgegevens, KvK-nummer, de herkomst van de gegevens (AVG art. 14) en een afmeldregel.
* Antwoordt iemand "afmelden", "geen interesse", "verwijder mij" e.d., dan staat het adres direct op de
  nooit-mailen-lijst en stopt alles wat klaarstond.
* **Verwijderverzoek (AVG art. 17)**: Clean → Privacy → Gegevens wissen, of `sellbird vergeet naam@bedrijf.nl`.
* Laat de teksten bij voorkeur eenmalig toetsen door een jurist: dit programma is geen juridisch advies.

## Commando's (in een venster in de projectmap, na `.venv\Scripts\activate`)

| Commando | Doet |
|---|---|
| `sellbird rapport` | Dagrapport tonen en opslaan |
| `sellbird backup` / `sellbird backup --herstel BESTAND.zip` | Back-up maken / terugzetten (de huidige stand wordt eerst ook bewaard) |
| `sellbird excel import lijst.xlsx` | Lijst importeren; er wordt niemand gemaild |
| `sellbird excel export --alles --uit contacten.xlsx` | Exporteren naar Excel |
| `sellbird grondslag naam@bedrijf.nl rechtspersoon` | Grondslag vastleggen (`rechtspersoon`, `toestemming` of `klant`) |
| `sellbird briefing naam@bedrijf.nl` | Afspraakvoorbereiding |
| `sellbird opschonen --proef` | Laten zien welke ongeldige contacten weg kunnen |
| `sellbird vergeet naam@bedrijf.nl` | Alle gegevens van iemand wissen |

## Bijwerken

Dubbelklik op **`Bijwerken.bat`**: eerst een back-up, dan de nieuwste versie ophalen (`git pull`),
onderdelen bijwerken en een controle. Gaat er iets mis, dan blijft de back-up in `data\backups` staan.

## Waar uw gegevens staan

Alles staat lokaal in deze map: `data\sellbird.db` (database), `data\backups`, `data\rapporten`,
`sellbird.local.yaml` (instellingen) en `.env` (sleutels). Deze bestanden komen **nooit** in git
(zie `.gitignore`). Let op: de repository is openbaar, zet er dus nooit klantgegevens of sleutels in.

## Licentie

Sellbird valt onder de AGPL-3.0; deze aanpassingen ook. Wijzigingen die u aan anderen aanbiedt
(bijvoorbeeld via een website) moeten openbaar beschikbaar zijn.
