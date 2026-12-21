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
  - Bij privéritten en buiten ritten wordt nooit locatie opgeslagen. Er is geen achtergrondtracking en de app vraagt
    geen locatie-op-de-achtergrond-toestemming (Android: geen `ACCESS_BACKGROUND_LOCATION`).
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
