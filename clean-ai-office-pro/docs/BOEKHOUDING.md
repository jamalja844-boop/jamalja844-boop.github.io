# Boekhouding en koppeling met uw boekhouder

## Wat zit waar

| Onderdeel | Menu |
|---|---|
| Verkoopfacturen maken, versturen, crediteren; uren factureren | Financieel → Financieel overzicht |
| Offerte omzetten naar factuur | Offertes → Geaccepteerd |
| Inkoopfacturen, leveranciers, bank, debiteuren, crediteuren, btw, winst en verlies, exports | Financieel → Boekhouding |
| Boekhoudpakket koppelen | Financieel → Boekhoudkoppeling |
| Wat uw boekhouder ziet | Financieel → Boekhoudersportaal |
| Boekhouder toevoegen, rechten, tweestapsverificatie | Instellingen → Gebruikers en Beveiliging |

- **Bank:** download bij uw bank een afschrift als CAMT.053 (ook zip) of MT940 en importeer het. Betalingen met een herkenbaar factuurnummer en bedrag worden vanzelf gekoppeld. Dezelfde regels nog eens inlezen boekt niets dubbel.
- **Betalen:** het programma betaalt nooit zelf. U registreert of koppelt betalingen die u bij uw bank hebt gedaan.
- **Herinneringen** gaan pas de deur uit nadat u ze hebt goedgekeurd.
- **Btw-overzicht:** bedoeld als voorbereiding, op factuurdatum. U of uw boekhouder controleert en verstuurt de aangifte.
- **Uren:** haal goedgekeurde uren op uit Clean Tijdregistratie bij Boekhouding → Uren overnemen. Maak daarna de conceptfacturen bij Financieel overzicht.

## Boekhoudpakket koppelen

1. Zet in uw eigen omgeving `DRY_RUN=false`. Let op: dan worden ook goedgekeurde e-mails echt verstuurd. In de testomgeving kan dit niet.
2. Kies uw pakket en vul de gegevens uit de tabel hieronder in. Klik op **Verbinding testen**.
3. Haal de keuzes op en kies administratie, rekeningen en btw-codes. Vraag uw boekhouder welke dat zijn.
4. Kies de datum vanaf wanneer facturen mee moeten. Neem de eerste dag die nog niet in het pakket is geboekt.
5. Klik op **Nu synchroniseren**, controleer de eerste facturen samen met uw boekhouder en zet daarna automatisch aan.

### Wat is er nodig per pakket?

| Pakket | Zelf regelen | Gaat automatisch mee | Doet u in het pakket |
|---|---|---|---|
| Exact Online | Abonnement; eigen app in het Exact App Center (client ID en secret) | relaties, verkoop, inkoop, pdf's | betalingen (bankkoppeling) |
| Moneybird | Abonnement; API-token met rechten verkoopfacturen, documenten en instellingen | relaties, verkoop, inkoop, betalingen, pdf's | – |
| e-Boekhouden.nl | Abonnement; API-token | relaties, verkoop, inkoop, betalingen | pdf's bewaren |
| Twinfield | Abonnement; client ID en secret via het developer portal | relaties, verkoop, inkoop met Nederlandse btw | betalingen, pdf's, inkoop verlegd/buitenland |
| SnelStart | Pakket met maatwerkkoppeling (controleer dit bij SnelStart); subscription key en koppelsleutel | relaties, verkoop, inkoop met Nederlandse btw, pdf's | betalingen, inkoop verlegd/buitenland |
| AFAS Profit | App connector met token en recht op FiEntries; per relatie eenmalig het AFAS-nummer invullen | verkoop, inkoop met Nederlandse btw | relaties, betalingen, pdf's, inkoop verlegd/buitenland |
| Yuki | Abonnement; webservice-toegangssleutel, vaak via de accountant | verkoop met klant en pdf, inkoop als bestand | inkoop boeken, betalingen |
| Visma eAccounting | Abonnement; client ID en secret op aanvraag bij Visma | relaties, verkoop en inkoop als concept, pdf's bij inkoop | definitief maken, betalingen, inkoop verlegd/buitenland |
| Eigen API | Een ontvanger volgens het formaat hieronder | alles | – |

Bij OAuth-pakketten vult u in de app-registratie dit retouradres in: `https://<uw domein>/api/accounting/oauth/callback`. Het staat ook op de koppelpagina.
Prijzen en voorwaarden van de pakketten wijzigen; controleer die bij de leverancier. Bankregels die u rechtstreeks op een categorie boekt, zoals bankkosten, gaan naar geen enkel pakket mee.

### Geen dubbele facturen

Van elke factuur wordt onthouden onder welk nummer die in het pakket staat. Valt de verbinding weg voordat er antwoord komt, dan zoekt het programma eerst of de factuur er al is.
Kan dat niet met zekerheid, dan verschijnt de factuur bij **Controleer** en beslist u.

## Boekhoudersportaal

Voeg uw boekhouder toe bij Instellingen → Gebruikers met de rol **boekhouder** en vink aan wat zichtbaar mag zijn.
Bij de eerste keer inloggen is tweestapsverificatie verplicht. De boekhouder kan alleen bekijken en downloaden. Elke export komt in het activiteitenlogboek. Toegang intrekken: zet *Mag inloggen* uit; dat werkt direct.

## Formaat van de eigen boekhoud-API

Elk verzoek is JSON en heeft deze headers:

| Header | Inhoud |
|---|---|
| `Authorization` | `Bearer <API-sleutel>` |
| `X-Clean-Timestamp` | tijd in seconden (Unix) |
| `X-Clean-Signature` | `sha256=` + HMAC-SHA256 met de ondertekensleutel over `{tijd}.{METHODE}.{pad met query}.` gevolgd door de ruwe body |
| `Idempotency-Key` | bij POST; dezelfde sleutel mag maar één keer worden verwerkt en geeft daarna hetzelfde `id` |

| Verzoek | Antwoord |
|---|---|
| `GET /status` | `{"naam": "..."}` |
| `POST /relaties`, `PUT /relaties/{id}` | `{"id": "..."}` |
| `POST /verkoopfacturen`, `/inkoopfacturen`, `/betalingen`, `/documenten` | `{"id": "..."}` |
| `GET /verkoopfacturen?nummer=&relatie=`, `GET /inkoopfacturen?nummer=&relatie=` | `{"facturen": [{"id": "..."}]}` of een lege lijst |

Een factuur bevat `id`, `nummer`, `omschrijving`, `datum`, `vervaldatum`, `relatie`, `regels` (`omschrijving`, `bedrag`, `pct`, `btw_soort`), `btw`, `excl` en `incl`. Bij inkoop komen daar `eigen_nummer`, `btw_aftrekbaar` en per regel `categorie` bij.
Documenten hebben `soort` en de `inhoud` als base64. Weiger verzoeken met een foute handtekening of een tijd die meer dan vijf minuten afwijkt.

## Wijzigingen in de database

Voor de eerste start van deze versie maakt het programma een volledige back-up in `backend/data/backups/voor-upgrade-…`. Mislukt die, dan start de nieuwe versie niet en blijft alles zoals het was. Daarna komen er alleen dingen bij; er wordt niets verwijderd of overschreven.

| Nieuwe tabellen | `suppliers`, `purchase_invoices`, `supplier_payments`, `bank_transactions`, `accounting_links`, `accounting_log` |
|---|---|
| Nieuwe velden | klanten: btw-nummer, KvK, btw verlegd · facturen: btw verlegd · gebruikers: tweestapsverificatie en rechten · uren: kenmerk uit de inklok-app · betalingen: banktransactie |

**Terug naar de oude versie:** stop het programma, zet de back-up terug (`pg_restore --clean --if-exists -d <database> <bestand>.dump`, of het `.db`-bestand bij SQLite) en start de vorige versie.
