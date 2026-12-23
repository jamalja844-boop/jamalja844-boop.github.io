# Koppelingen instellen

Alle koppelingen gebruiken **officiële API's** met veilige authenticatie (OAuth 2.0 of een
API-token). Sleutels voert u in onder **Koppelingen** in de app; ze worden versleuteld opgeslagen
in de database en nooit getoond of gelogd.

Werkwijze per koppeling:
1. Vraag de sleutel/het client-ID aan bij de aanbieder (zie hieronder).
2. Vul de sleutel in onder Koppelingen → API-sleutels, en eventuele velden (bijv. `site_url`) bij de koppeling.
3. Voor Google/Microsoft: klik **Autoriseren** en log in bij de aanbieder.
4. Klik **Verbinding testen**. Bij succes wordt de status `gekoppeld`.
5. Zet **Ingeschakeld** aan.
6. Zolang `DRY_RUN=true` blijft alles gesimuleerd. Zet `DRY_RUN=false` in `backend\.env` en herstart
   om echt te verzenden. Ook dan gaat elke verzending eerst langs het Goedkeuringscentrum.

**OAuth-redirect-URL** die u bij Google en Microsoft registreert:
`http://localhost:3000/api/oauth/callback` (lokaal) of `https://<uw-domein>/api/oauth/callback` (VPS).
Deze moet overeenkomen met `PUBLIC_URL` in `backend\.env`.

## Google (Gmail, Google Calendar, Google Drive)

1. Ga naar Google Cloud Console → maak een project.
2. Schakel in: *Gmail API*, *Google Calendar API*, *Google Drive API*.
3. OAuth-toestemmingsscherm: type *Intern* (Google Workspace) of *Extern* met uzelf als testgebruiker.
4. Inloggegevens → *OAuth-client-ID* → type *Webapplicatie* → redirect-URL zie hierboven.
5. Vul `google_client_id` en `google_client_secret` in en klik per dienst op **Autoriseren**.

Gebruikte rechten: `gmail.send` + `gmail.readonly` (lezen inbox, versturen na goedkeuring),
`calendar.events`, `drive.file` (alleen bestanden die deze app zelf uploadt).

## Microsoft (Outlook, Excel/OneDrive)

1. Microsoft Entra-beheercentrum → App-registraties → Nieuwe registratie.
2. Redirect-URI: platform *Web*, URL zie hierboven.
3. Certificaten en geheimen → nieuw clientgeheim.
4. API-machtigingen (gedelegeerd, Microsoft Graph): `Mail.Send`, `Mail.Read`, `Calendars.ReadWrite`,
   `Files.ReadWrite`, `offline_access`.
5. Vul `ms_client_id` en `ms_client_secret` in. Tenant: Instellingen → Microsoft (`common` of uw
   tenant-ID). Klik **Autoriseren** bij Outlook en/of Excel.

Excel-exports (maandrapport, klantenlijst) werken altijd lokaal als `.xlsx`; de koppeling uploadt
ze daarnaast naar OneDrive.

## WhatsApp Business API (Meta Cloud API)

1. Meta for Developers → app van het type *Business* → product *WhatsApp*.
2. Koppel een zakelijk telefoonnummer; noteer het **Phone number ID**.
3. Maak een **permanent toegangstoken** via een systeemgebruiker in Meta Business Manager
   (recht `whatsapp_business_messaging`).
4. Vul `whatsapp_token` in en bij de koppeling `phone_number_id`.

Let op: berichten aan iemand die u de afgelopen 24 uur niet heeft geschreven, vereisen volgens
de regels van Meta een **goedgekeurde berichttemplate**. Versie 1.0 verstuurt vrije tekst; voor
roosterberichten buiten het 24-uursvenster moet een template worden aangemaakt en aangesloten.
Alleen medewerkers met vastgelegde WhatsApp-toestemming ontvangen berichten.

Klantberichten ontvangen: zie [AI-TEAM.md](AI-TEAM.md#whatsapp-ontvangen).

## WordPress (website)

1. WordPress-beheer → Gebruikers → Profiel → *Applicatiewachtwoorden* → nieuw wachtwoord.
2. Vul `wordpress_app_password` in en bij de koppeling `site_url` (bijv.
   `https://www.cleanschoonmaakbedrijf.nl`) en `username`.
3. SEO-teksten worden standaard als **concept** in WordPress geplaatst (`publish_status=draft`),
   zodat u ze daar nog kunt nakijken.

## Metricool (Facebook, Instagram, LinkedIn)

Vereist een Metricool-abonnement met API-toegang. Vul `metricool_token`, `user_id` en `blog_id` in.
**Let op:** de gebruikte Metricool-endpoints zijn nog niet getest tegen een echt account; controleer
ze met de actuele API-documentatie van Metricool voordat u `DRY_RUN=false` zet.

## AI-modellen: OpenAI, Claude, Ollama

Zonder AI-sleutel werken alle agenten **regelgebaseerd** (gratis en lokaal): berekeningen, planning,
controles en vaste opdrachten werken volledig. Met een taalmodel kunnen ze daarnaast vrije vragen
beantwoorden, vertalen, betere conceptteksten schrijven en foto's inhoudelijk beoordelen.

- **OpenAI:** maak een API-sleutel op platform.openai.com → vul `openai_api_key` in.
- **Claude (Anthropic):** maak een API-sleutel in de Anthropic Console → vul `anthropic_api_key` in.
- **Ollama (lokaal, gratis, geen gegevens naar buiten):** installeer Ollama, `ollama pull llama3.1`,
  adres standaard `http://localhost:11434`.

Kies de standaardprovider en modellen onder Instellingen → AI; per agent kunt u een andere provider
en een maandbudget instellen. Kosten per agent ziet u onder Financieel → AI-kosten per agent.
Foto-analyse vereist OpenAI of Claude (vision).

## Overige gegevensbronnen

- **Adressen op de kaart:** PDOK Locatieserver (gratis overheidsdienst, geen sleutel; internet nodig).
- **Kaart:** OpenStreetMap-tegels (internet nodig).
- **Bankafschriften:** CAMT.053-bestand uploaden (export uit uw internetbankieren). Er is bewust
  geen betaalkoppeling: het systeem voert nooit betalingen uit.
- **Aanbestedingen:** een RSS-feed van een tenderdienst of zoekopdracht invoeren onder Sales.
