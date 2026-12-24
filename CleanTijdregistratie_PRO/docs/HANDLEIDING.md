# Handleiding – CLEAN TIJDREGISTRATIE PRO

## Rollen

| Rol | Mag |
|---|---|
| Eigenaar | Alles, inclusief gebruikers, back-ups herstellen en gegevens verwijderen |
| Administrator | Alles behalve eigenaarschap overdragen |
| Planner | Planning maken en publiceren; medewerkers, klanten en registraties inzien |
| Leidinggevende | Registraties corrigeren en goedkeuren, verlof beoordelen, rapportages |
| Administratie | Medewerkers, klanten, registraties, weekbriefjes mailen, loon inzien |
| Boekhouder | Loon en rapportages; overige gegevens alleen lezen |
| Medewerker / Chauffeur | Alleen de eigen app: klokken, eigen uren, planning, verlof |

Tweestapsverificatie (authenticator-app) is verplicht voor Eigenaar en Administrator (instelbaar in *Beheer → Instellingen*).

## Medewerkers-app

1. **Inloggen** met e-mail en wachtwoord. Daarna kunt u op uw eigen toestel een **pincode** instellen of (app)
   **vingerafdruk/Face ID** gebruiken. Na 5 foute pincodes moet u opnieuw met wachtwoord inloggen.
2. **Inklokken**: groene knop of **QR-code scannen**. De camera opent over het hele scherm; richt hem op de QR-code. Of tik op **Locatie kiezen**. Met een **NFC-tag** gaat het vanzelf: zie hieronder.
   Staat locatiecontrole aan, dan wordt op dat moment éénmalig uw positie bepaald en alleen de afstand tot de locatie
   opgeslagen (geen coördinaten). U kunt niet twee keer tegelijk ingeklokt zijn.
3. **Pauze**: *Pauze starten* / *Pauze beëindigen*.
4. **Werklijst**: vink per ruimte aan wat u heeft gedaan. **Uitklokken**: rode knop; loop de werklijst na en voeg zo nodig een
   opmerking toe. Wat niet is aangevinkt, ziet kantoor als *niet gedaan*.
5. **Geen bereik?** Acties worden op het toestel bewaard (max. 72 uur, instelbaar) en verzonden zodra er weer
   verbinding is, met de oorspronkelijke tijd.
6. **Mijn uren**: overzicht per week. **Handmatige uren** (vergeten te klokken) gaan ter goedkeuring naar de leidinggevende.
7. **Planning**: uw gepubliceerde diensten. **Taken**: afvinken met eventueel foto.
8. **Verlof** aanvragen; **ziek melden** (alleen datum, geen medische informatie) en later *hersteld*.
9. **Weekbriefje**: controleer uw uren en teken met de vinger.
10. **Meer**: taal (Nederlands, English, العربية, Türkçe, Polski, Français), account, pincode, 2FA, uitloggen.

## Kantoor (browser)

- **Dashboard**: wie is aan het werk, op pauze, te laat of nog niet ingeklokt; open diensten; uren, overuren,
  weekend/feestdag en personeelskosten van de gekozen periode (dag/week/maand/4 weken/kwartaal/jaar/aangepast).
  Ververst realtime.
- **Registraties**: zoeken en filteren; openen voor details, foto's en checklist. **Corrigeren** vraagt altijd een reden;
  oud en nieuw worden in de correctiegeschiedenis bewaard. Handmatige registraties goedkeuren of afwijzen.
- **Planning**: sleep diensten naar een andere dag of medewerker. Nieuwe diensten zijn *concept* (alleen zichtbaar voor
  planners) tot u op **Publiceren** klikt – pas dan ziet de medewerker ze. *Vorige week kopiëren* maakt concepten.
- **Weekbriefjes**: per medewerker per week; PDF en Excel downloaden; goedkeuren met handtekening.
  *E-mail voorbereiden* maakt een concept aan uren@cleanschoonmaakbedrijf.nl; het wordt pas verzonden als u in
  *Beheer → E-mail* op **Versturen** klikt.
- **Verlof en ziekte**: aanvragen goed- of afkeuren.
- **Medewerkers**: contract, uren per week, tarief met **loonhistorie** (geldig vanaf), pincode/app-toegang.
- **Klanten en locaties**: adres, coördinaten en straal voor locatiecontrole, checklist, **QR-PDF** om op te hangen.
  *Nieuwe QR* maakt de oude ongeldig.
- **Loon**: tarieven en toeslagen (zaterdag, zondag, feestdag, nacht, overuren) met ingangsdatum, reiskosten per km
  (met maximum aantal km per dag). Kies een periode (week, maand, 4-weken) en exporteer naar Excel, CSV of PDF. **Afsluiten** zet de periode
  vast; daarna zijn registraties in die periode niet meer te wijzigen tot iemand met loonrechten heropent (gelogd).
- **Rapportages**: urenrapport en loonrapport als PDF (met logo, bedrijfsgegevens, grafiek, paginanummers,
  handtekeningruimte) en Excel (opgemaakt, filters, vastgezette koppen, formules voor totalen, aparte tabbladen).
  De totalen in PDF, Excel, dashboard en loonexport zijn gelijk (geautomatiseerd getest).

## QR- en NFC-stickers

Open *Klanten en locaties → Wijzigen* bij een (opgeslagen) locatie:

- **Bestaande sticker koppelen**: scan met de telefoon de QR-code van een sticker die al bij de klant hangt (ook die van het
  medewerkersportaal) of houd de telefoon tegen de NFC-sticker. Een sticker hoort bij één locatie. De sticker zelf verandert niet.
- **NFC-tags programmeren**: gaat via het menu *NFC-tags* (zie hieronder).
- **Standaard werklijst toevoegen**: vult de werklijst met veelvoorkomende taken; pas deze per locatie aan. Schrijf `Ruimte: taak`
  om taken per ruimte te groeperen.

De camera voor QR-codes werkt live in de apps en via https; in een browser zonder https maakt u een foto van de code.

Op het dashboard ziet kantoor per medewerker live hoeveel taken zijn afgevinkt; bij *Registraties* staat per dienst het
uitgevoerde werk.

## Berekening van uren

- Gewerkte tijd = in- tot uitklokken min pauzes. Een handmatige pauze wordt naar rato over de categorieën verdeeld.
- Categorie per minuut (lokale tijd, zomer-/wintertijd correct): feestdag > zondag > zaterdag > normaal;
  nachttoeslag komt daarbovenop. Nederlandse feestdagen worden automatisch berekend.
- Overuren per week boven de contracturen (of de ingestelde grens), toegekend aan de laatste uren van de week.
- Reiskosten maximaal één keer per medewerker per dag.

## NFC-tags: automatisch in- en uitklokken

**Medewerker**: ontgrendel de telefoon en houd hem tegen de tag. De eerste scan klokt in, de volgende klokt uit; het scherm en een
telefoonmelding tonen klant, locatie, tijden en gewerkte tijd. Er is geen knop nodig. Een tweede scan binnen 60 seconden (instelbaar) telt niet.
Bent u al ingeklokt bij een andere locatie, of staat een dienst na 14 uur nog open, dan wordt de scan geweigerd met uitleg. Na het
uitklokken kunt u de werklijst nog 2 uur aanvullen. Zonder bereik wordt de scan bewaard en later met de juiste tijd verwerkt.

| Telefoon | App open | App op de achtergrond of dicht |
|---|---|---|
| Android 8 t/m 15 | direct | direct |
| Android 16 | direct | direct, mits *App-koppeling* is ingesteld |
| Android 17 en nieuwer | direct | na een tik op de melding van Android |
| iPhone XS en nieuwer | *Inklokken → NFC-tag scannen* in de app, of zoals hiernaast | na een tik op de melding van iOS |

Het scherm moet aan staan en de telefoon ontgrendeld zijn. Een iPhone leest geen tags in vliegtuigstand of terwijl de camera of Wallet
open is. De app moet op de telefoon zijn ingelogd.

**Kantoor** (*NFC-tags* in het menu, op een telefoon met de Clean-app):

- **Nieuwe NFC-tag toevoegen**: kies klant en werklocatie, sla op en houd een lege sticker (NTAG213, 215 of 216) tegen de telefoon.
- **Scannen** laat zien bij welke locatie een tag hoort. **Testen** controleert de tag. Geen van beide klokt iemand in.
- **Programmeren** beschrijft een sticker (opnieuw). **Wijzigen** koppelt de tag aan een andere locatie; opnieuw beschrijven is niet nodig.
- **Vervangen** maakt de oude sticker direct ongeldig en programmeert een nieuwe. **Deactiveren** schakelt een kwijtgeraakte tag uit.

Op elke tag staat een eigen, niet te raden adres. Bij programmeren wordt ook het chipnummer bewaard; op Android wordt een kopie op een
andere sticker daardoor geweigerd. Een iPhone geeft het chipnummer bij achtergrondscans niet door: daar werkt die controle niet. Zet
zo nodig *Locatiecontrole* aan.

## Beheer

- **Gebruikers**: aanmaken, rol kiezen, koppelen aan medewerker, blokkeren; verwijderen vraagt bevestiging.
- **Logboek**: alle wijzigingen met wie/wanneer/oud/nieuw.
- **API-sleutels**: voor koppelingen, met beperkte rechten; intrekken met één klik.
- **Back-ups**: maken, downloaden, uploaden en herstellen (met bevestiging).
- **Bewaartermijnen**: per gegevenssoort instelbaar (minimaal 30 dagen); dagelijks automatisch opgeschoond.
- **Privacy**: iedere gebruiker kan *Mijn gegevens* downloaden (inzageverzoek).
- **Systeemstatus**: database, schijfruimte, laatste back-up, mailinstelling.
