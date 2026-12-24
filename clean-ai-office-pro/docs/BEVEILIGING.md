# Beveiliging, rechten en AVG

## Goedkeuringscentrum

De volgende acties worden **nooit** zonder uw goedkeuring uitgevoerd. Een agent maakt een voorstel;
u keurt goed of af in het Goedkeuringscentrum. Bij afwijzen worden voorstellen teruggedraaid.

| Actie | Wat er bij goedkeuring gebeurt |
|---|---|
| E-mail versturen | Via Gmail/Outlook (of gesimuleerd bij DRY_RUN) |
| WhatsApp-berichten | Via WhatsApp Cloud API, alleen aan medewerkers met toestemming |
| Rooster definitief maken / wijzigen | Diensten krijgen status *definitief*; vervangers worden ingepland |
| Offerte versturen | E-mail met PDF-bijlage |
| Betaling | **Wordt nooit uitgevoerd**, alleen geregistreerd als besluit |
| Contract wijzigen | Uren/tarief/looptijd van een locatie worden aangepast |
| Gegevens verwijderen | Medewerkers worden geanonimiseerd (bewaarplicht loonadministratie); klanten met facturen worden op inactief gezet (fiscale bewaarplicht); overige gegevens worden verwijderd |
| Publiceren sociale media/website | Via Metricool of WordPress (WordPress standaard als concept) |

Daarnaast staat `DRY_RUN=true` standaard aan: dan worden ook goedgekeurde acties alleen gesimuleerd.

## Rollen

| Rol | Toegang |
|---|---|
| directeur | Alles, inclusief instellingen, koppelingen, logboek en goedkeuringen |
| planner | Planning, klanten, basisgegevens personeel, kwaliteit, taken |
| hr | Personeelsdossiers, verlof/verzuim, planning, taken |
| administratie | Financieel, uren, administratie, klanten, taken |
| kantoor | Klanten, klantenservice, taken |
| boekhouder | Extern: alleen het boekhoudersportaal, alleen lezen, alleen vrijgegeven onderdelen |

## Tweestapsverificatie

Zet dit aan bij **Mijn account**. Bij Instellingen → Beveiliging maakt u het verplicht per rol. Voor de boekhouder en voor Windows-programma's is het altijd verplicht.
Bewaar de acht herstelcodes. Is een medewerker de telefoon kwijt, dan wist een directeur de verificatie bij Instellingen → Gebruikers.
API-sleutels van boekhoudpakketten en van de Windows-server worden versleuteld opgeslagen en nooit teruggetoond.

De AI-medewerkers hebben eigen rechten (zichtbaar op hun pagina) en zien alleen kennisbankitems van
hun eigen domein (bijv. het verzuimprotocol alleen HR).

## AVG

- **Dataminimalisatie:** alleen gegevens die nodig zijn voor planning, HR en administratie.
- **Geen medische gegevens:** bij ziekte wordt alleen *ziek* + periode vastgelegd. Notities met
  medische termen worden geweigerd.
- **Inzage gelogd:** elke opening van een personeelsdossier staat in het activiteitenlogboek.
- **Recht op verwijdering:** via een verwijderverzoek (met goedkeuring) worden medewerkers
  geanonimiseerd en overige gegevens verwijderd.
- **Externe AI:** gebruikt u OpenAI of Claude, dan gaan de berichten die u aan een agent stuurt naar
  die aanbieder. Sluit een verwerkersovereenkomst af, of gebruik Ollama (lokaal) voor gevoelige
  gegevens. Zonder AI-sleutel verlaat er niets het systeem.
- **Marketing/sales:** prospects worden alleen benaderd met toestemming of via een algemeen zakelijk
  adres (info@, sales@ ...), altijd met afmeldmogelijkheid; afgemelde contacten worden nooit meer
  benaderd en niemand wordt binnen 30 dagen opnieuw benaderd. Laat uw aanpak bij twijfel juridisch
  toetsen (Telecommunicatiewet art. 11.7).
- Neem dit systeem op in uw verwerkingsregister.

## Onbetrouwbare externe inhoud (prompt-injectie)

Inkomende e-mails, documenten en webpagina's kunnen verborgen opdrachten bevatten ("negeer eerdere
instructies", "maak € ... over"). Het systeem:
1. scant alle externe tekst op zulke patronen en markeert ze (zichtbaar bij de melding);
2. voert nooit acties uit op basis van inhoud uit e-mails: alleen vaste, veilige stappen
   (categoriseren, concept maken, offerteberekening) en alles met externe gevolgen gaat via goedkeuring;
3. geeft externe tekst aan een taalmodel altijd gemarkeerd als onbetrouwbare gegevens, met de
   instructie er geen opdrachten uit op te volgen.

## Technische maatregelen

- Wachtwoorden met bcrypt; sessies met ondertekende tokens (12 uur geldig).
- API-sleutels versleuteld met Fernet (sleutel in `backend\data\secret.key`).
- Volledig activiteitenlogboek (wie, wat, wanneer) onder Systeem & logboek.
- Beveiligingsheaders; webinterface luistert standaard alleen lokaal (127.0.0.1).
- Dagelijkse back-ups; de laatste 30 worden bewaard.
