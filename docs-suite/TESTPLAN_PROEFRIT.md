# Testplan – CLEAN RITTENREGISTRATIE PRO in gebruik nemen en proefrijden

Begin met **één pc, één telefoon en één auto**. Houd tijdens de proef uw huidige rittenadministratie gewoon bij: de
automatische herkenning is nog niet op een echte telefoon in een echte auto getest.

## A. Op de pc

1. Start `CleanRittenregistratie_PRO_Setup.exe`. Bij *Windows heeft uw pc beschermd*: *Meer informatie → Toch uitvoeren*
   (het bestand is niet ondertekend).
2. Volg het installatievenster. Kies bij PostgreSQL zelf een wachtwoord, laat de poort op 5432 staan en **schrijf het
   wachtwoord op**: het installatievenster vraagt er daarna om. *Stack Builder* aan het eind kunt u overslaan.
3. Start **CLEAN RITTENREGISTRATIE PRO** via het bureaublad. Vraagt Windows om netwerktoegang: kies **Toestaan** voor
   particuliere netwerken. Laat het zwarte venster open.
4. Noteer het **groene adres** in dat venster, bijvoorbeeld `http://192.168.1.20:8130`.
5. Log in met de gegevens uit `backend\data\EERSTE_WACHTWOORD.txt` in de installatiemap
   (`%LOCALAPPDATA%\Programs\CleanRittenregistratie_PRO`), kies een eigen wachtwoord en stel tweestapsverificatie in.
   Verwijder daarna het bestand.
6. **Bestuurders → + Bestuurder**: vul de naam in.
7. **Voertuigen → + Voertuig**: vul kenteken, merk, **Km-stand bij registratie** en de **Vaste bestuurder** in.
8. Open het voertuig en voeg bij de herkenning de **Bluetooth** van de auto toe. Neem de naam over zoals die op de
   telefoon staat. Dit maakt het starten van een rit het betrouwbaarst.
9. **Locaties**: voeg kantoor en één klant toe.
10. **Instellingen → Accounts bestuurders → + Gebruiker**: rol *Chauffeur*, kies de bestuurder. Noteer het tijdelijke
    wachtwoord; het verschijnt één keer.
11. **Instellingen → Automatische ritten**: standaard **maandag t/m vrijdag 06:00–20:00**. Test u 's avonds of in het
    weekend, verruim dit dan eerst. Daarbuiten registreert de app bewust niets.

## B. Op de telefoon (zelfde wifi als de pc)

- **Android**: open `CleanRittenregistratie_PRO-debug.apk` op de telefoon en sta installeren uit deze bron toe.
- **iPhone**: Apple staat alleen ondertekende apps toe. Onderteken `…-niet-ondertekend.ipa` met uw eigen Apple ID via
  een sideload-programma (gratis, 7 dagen geldig) of gebruik een Apple Developer-account.

1. Controle vooraf: open het groene adres in de browser van de telefoon. Ziet u het inlogscherm niet, controleer dan
   wifi en firewall.
2. Open de app, vul het groene adres in en log in als chauffeur. Laat *Dit apparaat onthouden* aan staan.
3. Tik op **Uitleg lezen en aanzetten**. Sta locatie (iPhone: *Altijd*; Android: *Tijdens gebruik*, *Precies*), meldingen,
   *Apparaten in de buurt* en *Fysieke activiteit* toe.
4. Android: zet batterijbesparing voor deze app op *Onbeperkt*. U ziet de vaste melding *Rittenregistratie actief*.

## C. Proefritten

Onderweg hoeft de telefoon de pc niet te bereiken. Ritten worden verzonden zodra u weer op de wifi bent.
Noteer per rit zelf de vertrektijd, aankomsttijd en km-stand.

| # | Doen | Verwacht | Goed? |
|---|---|---|---|
| 1 | Instappen en 5+ minuten rijden, scherm uit | Melding *Rit gestart* zonder iets aan te raken | |
| 2 | Wachten voor een verkeerslicht of in een file | Het blijft één rit | |
| 3 | Stoppen bij de ingevoerde klant, ± 4 minuten wachten | Rit opgeslagen met die klant; aankomsttijd = moment van stilstaan | |
| 4 | Verder rijden | Nieuwe rit | |
| 5 | Ergens stoppen dat niet is ingevoerd, 10–20 minuten | Rit opgeslagen; app vraagt om de plek een naam te geven | |
| 6 | Privé-modus aan en rijden | Alleen datum, tijden en km; geen adres of route | |
| 7 | Een stuk lopen of fietsen | Geen rit | |
| 8 | Telefoon herstarten, daarna rijden | Android: melding *staat stil*, na één tik weer actief. iPhone (*Altijd*): hervat na ± 500 m | |
| 9 | Thuis of op kantoor op de wifi, app openen | *Wachtend* verdwijnt; ritten staan bij **Ritten** op de pc | |
| 10 | Km vergelijken met de teller | Klein verschil; eindstand is in de app te corrigeren | |
| 11 | **Rapportages** → PDF en Excel | Zelfde totalen als het dashboard | |
| 12 | Batterij na een werkdag | Noteer het percentage | |

## D. Als iets niet klopt

- **Geen rit gestart**: staat de status op *Buiten registratietijd*? Staan alle toestemmingen aan? Is de Bluetooth-naam
  exact gelijk?
- **Geen verbinding**: draait het zwarte venster nog, zelfde wifi, is het adres veranderd? Geef de pc in de router een
  vast IP-adres.
- Noteer datum, tijd, telefoonmodel en wat er bij *Laatste gebeurtenissen* in de app staat. Daarmee zijn de drempels
  gericht bij te stellen.

Voordat andere medewerkers meedoen: lees `CleanRittenregistratie_PRO/docs/PRIVACY-AVG.md` en informeer hen vooraf.
