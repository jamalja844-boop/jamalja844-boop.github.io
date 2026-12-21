# Handleiding – CLEAN SMTP PRO

## Rollen

| Rol | Mag |
|---|---|
| Eigenaar / Administrator | Alles: accounts, domeinen, contacten, sjablonen, campagnes, goedkeuren, berichten, webhooks, instellingen, gebruikers, API-sleutels, back-ups, logboek |
| Leidinggevende | Campagnes en sjablonen maken, campagnes **goedkeuren**, contacten en berichten inzien, rapportages |
| Administratie | Contacten beheren en importeren, sjablonen, campagnes maken en indienen, berichten inzien, rapportages |
| Planner | Dashboard, campagnes en sjablonen inzien |
| Boekhouder | Dashboard, berichten inzien, rapportages |
| Medewerker / Chauffeur | Geen toegang (deze rollen gebruiken de andere apps) |

## Dagelijks gebruik

**Dashboard** – echte tellingen voor de gekozen periode: verzonden, uitgesteld (wacht op nieuwe poging), mislukt,
bounce, onderdrukt (niet verstuurd wegens afmelding/bounce) en afgemeld. Daarnaast verbruik per account ten opzichte
van de uur-/daglimiet, de status van de domeinen en de laatste fouten. Openingen, klikken en "spamplaatsing" worden
niet gemeten en dus niet getoond.

**Campagne versturen**
1. *Campagnes → Nieuw*: naam, onderwerp, account, lijsten (u ziet per lijst hoeveel contacten bereikbaar zijn).
2. Inhoud: sleep blokken uit het palet naar de mail of kies *HTML*. Rechts ziet u het voorbeeld op desktop, mobiel
   of als platte tekst. Gebruik velden zoals `{{voornaam}}`. Een afmeldlink wordt automatisch toegevoegd als
   `{{afmeldlink}}` ontbreekt.
3. Eventueel bijlagen (pdf, afbeeldingen, csv, xlsx; max. 20 MB) en een verzendmoment.
4. **Testmail** naar uzelf (wordt als `[TEST]` verstuurd, niet naar de lijst).
5. **Indienen** → een leidinggevende **keurt goed** (met vier-ogenprincipe mag dat niet dezelfde persoon zijn).
   Zonder verzendmoment start het verzenden direct; anders op het ingeplande moment.
6. Tijdens het verzenden kunt u **annuleren**: berichten die nog in de wachtrij staan worden dan niet verstuurd.

Bij het starten worden overgeslagen: afgemelde contacten, bounces, contacten op de onderdrukkingslijst, contacten
die double opt-in nog niet bevestigden en contacten zonder grondslag. Het aantal per reden staat bij de campagne.

**Contacten importeren** – *Contacten → Importeren*: kies een CSV- of Excelbestand, controleer het voorbeeld en de
kolomkoppeling, kies de grondslag (toestemming / bestaande klant) en de bron, en bevestig dat u die grondslag kunt
aantonen. Dubbele adressen worden samengevoegd; afgemelde adressen worden **nooit** opnieuw aangemeld.

**Berichten** – alle verzonden en wachtende berichten met status, pogingen, serverantwoord en gebeurtenissen.
Een mislukt bericht kunt u opnieuw proberen; een wachtend bericht annuleren.

**Rapportages** – kies dag, week, maand, 4 weken, kwartaal, jaar of een eigen periode en download PDF of Excel.
De totalen zijn gelijk aan het dashboard (dezelfde berekening; dit wordt automatisch getest).

## Inrichting

- **Accounts**: per account host, poort, beveiliging (STARTTLS/SSL), inlog, afzender, antwoordadres, limieten en
  doel. *Verbinding testen* logt in zonder te versturen; *Testmail* verstuurt één bericht naar het opgegeven adres.
- **Domeinen**: na *Controleren* ziet u per record (SPF, DKIM, DMARC, MX) of het klopt en wat u moet aanpassen.
  Het DKIM-record (`<selector>._domainkey`) wordt voor u gemaakt. *Sleutel vernieuwen* maakt een nieuwe selector;
  zet dan eerst het nieuwe record in DNS.
- **Webhooks**: een URL die bij gekozen gebeurtenissen een POST krijgt, ondertekend met
  `X-Clean-Signature: sha256=<HMAC-SHA256 van "<X-Clean-Timestamp>.<body>">`. *Ping* verstuurt een testgebeurtenis.
- **Beheer → Verzending**: transactioneel account, maximaal aantal pogingen, wachttijden, batchgrootte,
  vier-ogenprincipe, max. ontvangers per API-aanroep. **Beheer → Afzender**: voettekst en afmeldtekst.

## API (voor de andere apps en eigen software)

Alle aanroepen met de header `X-API-Key`. Documentatie: `/api/docs`.

| Aanroep | Recht | Doel |
|---|---|---|
| `POST /api/v1/send` | `verzenden` | Transactionele mail (bijv. rapport, factuur, wachtwoord-reset) met bijlagen |
| `GET /api/v1/messages/{id}` | `verzenden` | Status van een eigen bericht |
| `POST /api/v1/contacts` | `contacten` | Aanmelding via website (krijgt een bevestigingsmail: double opt-in) |
| `POST /api/v1/bounces` | `bounces` | Bouncebericht (DSN) aanleveren, bijv. via `scripts/bounce_pipe.py` |
| `GET /api/v1/stats` | `statistieken:lezen` | Tellingen per periode |

Via de API kan **geen** nieuwsbrief worden verstuurd; campagnes gaan altijd via goedkeuring in de webinterface.
