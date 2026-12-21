# Privacy (AVG) en fiscale eisen – CLEAN RITTENREGISTRATIE PRO

Gecontroleerd op 20 december 2026 aan de hand van de officiële bronnen hieronder. Regels kunnen wijzigen: controleer ze
bij elke jaarwisseling en pas de instellingen aan. Dit document is geen juridisch advies.

## Belastingdienst: sluitende rittenregistratie

Bron: belastingdienst.nl, *Hoe houd ik een sluitende rittenregistratie bij?* (bijgewerkt december 2026).

| Eis | Hoe de software dit vastlegt |
|---|---|
| Per auto: merk, type, kenteken, periode waarin de auto beschikbaar was | Voertuig: merk, model, kenteken, *beschikbaar vanaf/tot*; staat bovenaan elk voertuig in het rapport |
| Per zakelijke rit: datum, begin- en eindstand, vertrek- en aankomstadres, soort rit, afwijkende route, privé-omrijkilometers | Alle velden in de app en in het rapport *Rittenregistratie* |
| Per privérit: begin- en eindstand en soort rit (opeenvolgende privéritten mogen worden samengevoegd) | Privéritten zonder adresplicht in het rapport; optie *Privéritten samenvoegen* |
| Woon-werkverkeer telt als zakelijk | Ritsoort *Woon-werk* staat standaard op fiscaal *zakelijk* (instelbaar) |
| Bewaren tot 5 jaar na afloop van het kalenderjaar | Bewaartermijn *Ritten en kosten* staat op 7 jaar (2.557 dagen); instelbaar, zet deze nooit korter dan 6 jaar |

Kilometervergoeding (onbelast maximum): € 0,23 per km in 2024 en 2025, € 0,25 per km in 2026. Deze bedragen staan
**niet vast in de code**: ze staan als perioden in *Instellingen → Kilometervergoeding* en elke rit gebruikt het tarief dat op
de ritdatum gold. Voeg voor een nieuw jaar een nieuwe periode toe zodra de Belastingdienst het bedrag bekendmaakt.

Een verklaring *geen privégebruik* zet u per voertuig aan; de app weigert dan privéritten met dat voertuig, en het
dashboard waarschuwt als de privé-kilometers het ingestelde jaarmaximum (standaard 500 km) naderen.

## AVG: locatiegegevens en personeelsregistratie

Bron: Autoriteit Persoonsgegevens, *Volgsystemen in het vervoer* (bijgewerkt 13 december 2024) en de AVG.

- Een volgsysteem dat niet wettelijk verplicht is, mag alleen met een geldige reden die zwaarder weegt dan de privacy van
  de bestuurder; bij privégebruik gaat privacy voor. Gegevens moeten beveiligd zijn en worden verwijderd zodra ze niet meer
  nodig zijn. Een ondernemingsraad (indien aanwezig) heeft instemmingsrecht bij invoering.
- **Wat de software technisch afdwingt (op de server, niet alleen in de app):**
  - GPS-punten worden alleen opgeslagen tijdens een **actieve** rit met fiscaal **zakelijke** ritsoort waarvoor GPS is
    toegestaan, en (bij de telefoon) alleen als de chauffeur GPS bij de start zelf heeft aangezet. Alle andere punten
    worden door de server geweigerd — ook van een GPS-box.
  - Bij privéritten en buiten ritten wordt nooit locatie opgeslagen. Handmatige ritten gebruiken geen achtergrondlocatie.
    De app vraagt op Android **geen** `ACCESS_BACKGROUND_LOCATION`: automatische ritten werken met een zichtbare
    voorgrondservice (vaste melding *Rittenregistratie actief*).
  - De chauffeur ziet tijdens een GPS-rit steeds een 📍-melding. Op kantoor is per rit zichtbaar of GPS aan stond.
  - *Instellingen → GPS → Uit* zet locatieregistratie voor iedereen uit.
  - GPS-routes worden na 90 dagen automatisch verwijderd (instelbaar in *Bewaartermijnen*); de rit zelf (km-standen,
    adressen) blijft bewaard voor de Belastingdienst.
  - Hardwaremodules: tokens worden alleen gehasht opgeslagen; posities buiten een actieve zakelijke rit worden direct
    weggegooid en alleen geteld.
- **Overige persoonsgegevens**: alleen wat nodig is (naam, personeelsnummer, contact, rijbewijsdatum). Van de tankpas
  alleen de laatste cijfers. **Tenaamstellingscodes worden nooit opgeslagen**: de kentekenbewijs-scan leest naam, adres en
  code niet uit, de foto wordt niet bewaard en de server weigert tekst met een tenaamstellingscode of een getal van 10
  cijfers in voertuig- en documentvelden.
- Foto's (km-teller, bonnen) en documenten worden versleuteld opgeslagen; km-foto's worden na 400 dagen verwijderd.
- Rechten van betrokkenen: een bestuurder kan via *Account* een export van de eigen gegevens downloaden. Verwijderen van
  ritten is beperkt door de fiscale bewaarplicht.
- Beveiliging: rollen en rechten op de server, 2FA (verplicht voor eigenaar/administrator), logboek van wijzigingen en
  correcties met reden, versleutelde back-ups (bewaar `data/secret.key` apart).

**Voordat u GPS gebruikt:** leg de reden vast (bv. kilometeradministratie Belastingdienst, veiligheid), voer zo nodig een
DPIA uit, informeer de bestuurders schriftelijk (wat, wanneer, hoe lang) en vraag instemming van de OR als die er is.
Zonder grondslag: zet GPS uit; de rittenregistratie werkt volledig zonder GPS.

## Automatische rittenregistratie

Automatisch registreren is een vorm van volgen en weegt zwaarder dan GPS tijdens een zelf gestarte rit. Daarom:

- **Alleen na toestemming van de bestuurder in de app**, met een uitleg van wat, wanneer en hoe lang. De server bewaart
  de versie van de tekst en het tijdstip, en weigert automatische ritten van een bestuurder zonder geldige toestemming.
  Kantoor kan het voor iedereen uitzetten (*Instellingen → Automatische ritten → toegestaan*); de bestuurder kan het
  altijd zelf uitzetten. Toestemming is in een arbeidsrelatie zelden vrij gegeven: leg daarnaast een **eigen grondslag**
  vast (gerechtvaardigd belang: sluitende rittenregistratie, klantbezoeken), voer een DPIA uit en vraag instemming van de
  OR als die er is. Zonder grondslag: laat het uit; handmatige ritten blijven volledig werken.
- **Registratievenster**: alleen op de ingestelde dagen en tijden (standaard ma–vr 06:00–20:00). Daarbuiten meet de app
  niets en weigert de server ook events en posities met een tijdstip buiten het venster (ook van een GPS-box).
- **Privé-modus**: alleen datum, tijden en km-standen (wat de Belastingdienst voor privéritten vraagt). Geen adres, geen
  coördinaten, geen route, geen live-positie — dit wordt op de server afgedwongen, niet alleen in de app.
  Privé-adressen die een bestuurder zelf benoemt (bijv. thuis) zijn alleen voor die bestuurder zichtbaar.
- **Geen verborgen tracking**: op Android een vaste melding zolang het aan staat, op iOS de blauwe locatie-indicator;
  in de app staat steeds de status. Op het live-dashboard staan alleen bestuurders in een zakelijke rit of net gestopt;
  de laatste positie wordt na **2 dagen** verwijderd (*Bewaartermijnen*), GPS-routes na 90 dagen.
- **Minimale gegevens**: Bluetooth wordt alleen gebruikt om de verbinding met de eigen, door kantoor ingestelde auto te
  herkennen; andere apparaten worden genegeerd en niet opgeslagen. Bewegingsherkenning wordt alleen als soort
  (auto/lopen/fiets/stil) gebruikt en niet bewaard.
- **Inklokken** in Tijdregistratie gebeurt nooit automatisch: de app vraagt het en de bestuurder beslist.
- Adressen bij coördinaten worden opgezocht via de PDOK Locatieserver (Nederlandse overheid). Daarbij gaan alleen
  coördinaten naar PDOK, geen naam of kenteken. Zet het uit onder *Instellingen → Adressen* als u dat niet wilt.
