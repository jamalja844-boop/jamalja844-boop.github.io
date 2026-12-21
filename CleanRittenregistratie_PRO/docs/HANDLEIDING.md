# Handleiding – CLEAN RITTENREGISTRATIE PRO

## Voor de chauffeur (telefoon)

**Inloggen.** Open de app (of het serveradres in de browser) en log in met het account van kantoor. Bij de eerste keer
kiest u een eigen wachtwoord. Onder *Meer → Account* kunt u een pincode en tweestapsverificatie instellen.

**Rit starten.**
1. Tik op de groene knop **START RIT**.
2. Kies het voertuig (uw vaste voertuig staat bovenaan) en de soort rit (zakelijk, woon-werk, materiaal, privé…).
3. Tik op **Foto km-teller** en fotografeer het dashboard. De app stelt de *totale* km-stand voor en laat zien welke
   getallen níet zijn gebruikt (dagteller, snelheid, actieradius). **Controleer het getal** en pas het aan als het niet
   klopt; een aangepaste waarde wordt als "gecorrigeerd" bewaard. Zonder foto mag u de stand ook zelf invullen.
4. Vul het vertrekadres in (of tik op een ⭐ favoriet) en bij zakelijke ritten het doel of de klant.
5. Alleen bij zakelijke rittypes waarvoor kantoor GPS toestaat, kunt u **GPS-route vastleggen** aanvinken.
   Dat is uw eigen keuze. Tijdens de rit ziet u dan steeds het 📍-symbool. GPS stopt automatisch bij STOP RIT.
   Houd de app open; als de telefoon de app op de achtergrond zet, kan de GPS pauzeren.

**Onderweg.** *Tussenstop* voegt een adres toe. *Annuleren* kan binnen 15 minuten na de start (bijv. verkeerd gestart).

**Rit stoppen.** Tik op de rode knop **STOP RIT**, maak weer een foto van de km-teller, controleer de eindstand, vul het
aankomstadres in en eventueel privé-omrijkilometers (een privé-omweg tijdens een zakelijke rit) en de reden van een
afwijkende route. De app weigert een eindstand die lager is dan de beginstand en waarschuwt bij onwaarschijnlijke
afstanden, gaten met de vorige rit, een foto die al eerder is gebruikt of een grote afwijking met de GPS-afstand.

**Zonder internet.** Start en stop worden op de telefoon bewaard (zonder foto en zonder GPS) en automatisch verzonden
zodra er weer verbinding is. Een rit wordt daarbij nooit dubbel geregistreerd.

**Werktijd.** Na de rit verschijnt *Inklokken*. Onder **Werk** klokt u in en uit bij een locatie van
CLEAN TIJDREGISTRATIE PRO. Inklokken kan pas als er geen rit loopt: reistijd en werktijd blijven gescheiden.

**Kosten.** Onder **Kosten** maakt u een foto van de bon; leverancier, datum, liters, btw en totaal worden voorgesteld.
Controleer, vul aan en tik op *Indienen*. Kantoor keurt goed of af; u krijgt daarvan een melding.

**Overig (Meer).** Documenten van uw voertuig (bijv. verzekeringsbewijs bij schade), eigen favoriete adressen,
meldingen, taal (Nederlands, English, العربية, Türkçe, Polski, Français) en uw account.

## Voor kantoor (browser)

- **Dashboard**: ritten, kilometers (zakelijk/privé), kosten, km-vergoeding, ritten met waarschuwingen, wie er nu onderweg
  is (met of zonder GPS) en herinneringen. Kies de periode met de periodekiezer.
- **Ritten**: filter op periode, voertuig en bestuurder. Klik een rit voor details, km-foto's en de kaart.
  *Rit handmatig* (bv. vergeten te registreren) en *Corrigeren* vragen altijd een reden; de oude en nieuwe waarden komen
  in het logboek en de bestuurder krijgt een melding. Overlappende ritten voor hetzelfde voertuig of dezelfde bestuurder
  worden geweigerd. Vink ritten aan en kies *Goedkeuren*.
- **Kosten**: beoordeel ingediende kosten (bon bekijken), voeg facturen toe.
- **Rapportages**: Rittenregistratie (Belastingdienst-indeling), Kilometervergoeding, Kosten en Vloot, per dag, week,
  maand, 4 weken, kwartaal, jaar of een eigen periode, als PDF (A4, logo, totalen, grafiek, paginanummers, handtekeningvelden)
  of Excel. De totalen in PDF, Excel en dashboard komen uit dezelfde berekening en zijn automatisch getest.
- **Voertuigen**: *+ Voertuig* → kenteken invullen → **RDW opzoeken** vult merk, model, brandstof, APK, cataloguswaarde,
  CO₂ enz. in. Of **Kentekenbewijs scannen**: de foto wordt alleen in het geheugen gelezen en niet opgeslagen; naam, adres
  en tenaamstellingscode worden genegeerd. Controleer altijd alle velden. In het **documentenvak** bewaart u
  (versleuteld) polis, leasecontract, APK-rapport enz. met een vervaldatum voor herinneringen.
- **Bestuurders**: personeelsnummer (koppeling met Tijdregistratie), rijbewijsdatum, km-vergoeding eigen auto.
  Een account maakt u onder *Instellingen → Accounts bestuurders* (rol *Chauffeur*).
- **Hardwaremodules**: GPS-box of OBD-II-tracker koppelen (zie INSTALLATIE.md). Posities buiten een actieve zakelijke rit
  worden direct weggegooid.
- **Instellingen**: ritsoorten (fiscaal zakelijk/privé, vergoeding, GPS), **kilometervergoeding per periode**, controles
  op km-standen, GPS, herinneringen, kaart, gedeelde favorieten, koppelingen, gebruikers, e-mail, API-sleutels, back-ups,
  bewaartermijnen, logboek en beveiliging.

## Rollen

| Rol | Mag |
|---|---|
| Eigenaar / Administrator | Alles, inclusief gebruikers, instellingen, API-sleutels, back-ups en logboek |
| Planner | Dashboard; ritten, voertuigen en bestuurders inzien |
| Leidinggevende | Dashboard, ritten beheren en goedkeuren, kosten beoordelen, rapportages; voertuigen, bestuurders en documenten inzien |
| Administratie | Ritten, voertuigen, bestuurders, kosten, documenten en rapportages beheren; e-mail versturen |
| Boekhouder | Kosten beoordelen en rapportages; ritten, voertuigen en documenten inzien |
| Chauffeur / Medewerker | Alleen de eigen ritten, kosten, favorieten en documenten van het eigen voertuig |

De precieze rechten per rol staan in `backend/app/config.py` (`PERMS`) en worden door de server afgedwongen.
