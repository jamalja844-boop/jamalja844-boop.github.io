# AI-commandocentrum: het zelfstandige AI-team

Menu **Kantoor → AI-commandocentrum** (alleen voor de directeur). U geeft een doel; de AI-directieassistent
verdeelt het in taken, een medewerker voert uit, een andere medewerker controleert, en u beslist.

## Zo verloopt een taak

1. **Verdelen.** "Bekijk verdeling" toont vooraf wie wat doet en in welke volgorde.
2. **Uitvoeren** met uw gegevens in de database (uren, facturen, roosters, klantberichten).
3. **Controleren** door een collega. Fouten worden waar mogelijk hersteld en opnieuw gecontroleerd; u ziet wat er is hersteld.
4. **Voorleggen.** Alles wat naar buiten gaat of definitief wordt, komt als verzoek onder "Uw goedkeuring".
5. **Opvolgen.** Bij een technische fout volgen maximaal 3 pogingen. Ontbreekt er informatie, dan stelt het team u een vraag.

## Wat het team kan

| Medewerker | Werk | Controle door |
|---|---|---|
| Klantenservice | E-mail en WhatsApp beantwoorden | Kwaliteit |
| Kwaliteit | Hercontrole na een klacht plannen | Projectmanager |
| Planner | Weekrooster, open diensten bezetten, spoed | HR / Directie |
| HR | Ontbrekende uren opvragen, aflopende contracten | Planner / Directie |
| Administratie | Uren controleren, factuurvragen | Facturatie / Debiteuren |
| Facturatie | Facturen uit goedgekeurde uren | Administratie |
| Debiteuren | Betalingsherinneringen | Administratie |
| Offertemedewerker | Offerte maken, offertes opvolgen | Administratie / Sales |
| Marketing | Socialmediaberichten, SEO-pagina's | Directie |

De vaste werkwijzen werken **zonder taalmodel en zonder API-sleutel**. Teksten zijn dan zakelijke standaardteksten.
Een vrije opdracht ("schrijf een memo over …") gaat naar Codex of Ollama op uw pc als die gekoppeld is. Anders wacht de taak op u;
u kunt hem dan ook in Claude Desktop of Claude Code afmaken.

## Zelfstandig werken

Met de schakelaar **Zelfstandig werken** pakt het team elke minuut nieuwe klantberichten (tot 7 dagen oud) en de dagtaken op.
In de testomgeving staat dit aan, in een gewone installatie **uit** tot u het aanzet. Goedkeuring blijft altijd nodig.
Het team werkt alleen als het programma draait.

## Codex en Claude

- **Codex** (ChatGPT-abonnement) en **Ollama** mogen vrije taken automatisch uitvoeren via CleanAIConnector.
- **Claude** gebruikt u zelf in Claude Desktop of Claude Code. Automatisch aanroepen met een abonnement staat Anthropic niet toe.
- MCP-functies: `get_team_overview` (stand van zaken), `start_team_goal` (doel geven), `submit_team_result` (vrije taak inleveren).
  Goedkeuren kan alleen in het programma zelf.
- Is een pc al eerder gekoppeld? Zet deze drie functies dan aan bij Beheer → AI-koppelingen → rechten van die koppeling.
- Het team gebruikt nooit betaalde OpenAI- of Claude-sleutels, ook niet als die zijn ingevuld.

## WhatsApp ontvangen

Zonder Meta-koppeling: Klantenservice → **+ WhatsApp invoeren**. Automatisch ontvangen vraagt een openbaar https-adres (zie [VPS.md](VPS.md)):

1. Vul bij Koppelingen `whatsapp_app_secret` in (Meta-app → Settings → Basic) en kies zelf een lang `whatsapp_verify_token`.
2. Stel in Meta bij WhatsApp → Configuration de webhook in op `https://<uw adres>/api/whatsapp/webhook` met hetzelfde verificatietoken.
3. Abonneer op het veld `messages`.

Berichten zonder geldige handtekening van Meta worden geweigerd. Berichten van medewerkers gaan alleen als melding naar u.
Een antwoord buiten het 24-uursvenster vereist een goedgekeurde template; die is niet ingebouwd.
