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
2. **Inklokken**: groene knop. Kies de locatie via **QR-code scannen** (hangt op locatie) of **Locatie kiezen**.
   Staat locatiecontrole aan, dan wordt op dat moment éénmalig uw positie bepaald en alleen de afstand tot de locatie
   opgeslagen (geen coördinaten). U kunt niet twee keer tegelijk ingeklokt zijn.
3. **Pauze**: *Pauze starten* / *Pauze beëindigen*.
4. **Uitklokken**: rode knop. Vink de checklist af, voeg zo nodig een opmerking of foto toe.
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

## Berekening van uren

- Gewerkte tijd = in- tot uitklokken min pauzes. Een handmatige pauze wordt naar rato over de categorieën verdeeld.
- Categorie per minuut (lokale tijd, zomer-/wintertijd correct): feestdag > zondag > zaterdag > normaal;
  nachttoeslag komt daarbovenop. Nederlandse feestdagen worden automatisch berekend.
- Overuren per week boven de contracturen (of de ingestelde grens), toegekend aan de laatste uren van de week.
- Reiskosten maximaal één keer per medewerker per dag.

## Beheer

- **Gebruikers**: aanmaken, rol kiezen, koppelen aan medewerker, blokkeren; verwijderen vraagt bevestiging.
- **Logboek**: alle wijzigingen met wie/wanneer/oud/nieuw.
- **API-sleutels**: voor koppelingen, met beperkte rechten; intrekken met één klik.
- **Back-ups**: maken, downloaden, uploaden en herstellen (met bevestiging).
- **Bewaartermijnen**: per gegevenssoort instelbaar (minimaal 30 dagen); dagelijks automatisch opgeschoond.
- **Privacy**: iedere gebruiker kan *Mijn gegevens* downloaden (inzageverzoek).
- **Systeemstatus**: database, schijfruimte, laatste back-up, mailinstelling.
