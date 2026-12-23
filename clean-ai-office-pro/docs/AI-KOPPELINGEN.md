# AI-koppelingen: uw eigen abonnement gebruiken (Codex, Claude, Ollama)

CLEAN BUSINESS PRO gebruikt AI **zonder verplichte OpenAI- of Anthropic-API-sleutel** en **zonder
automatische overstap naar een betaalde API**. De AI draait in de officiële apps op uw eigen pc, met
uw eigen abonnement. CLEAN BUSINESS PRO levert daarvoor:

- **Clean Business MCP Server**: uw bedrijfsfuncties (klanten, offertes, facturen, planning …) als
  MCP-functies die Codex, Claude Desktop en Claude Code kunnen gebruiken;
- **CleanAIConnector** (`CleanAIConnector.exe`): een klein programma op de pc dat de MCP-server
  levert, opdrachten uit de wachtrij (bijv. vanaf uw telefoon) uitvoert met Codex of Ollama, en de
  knoppen uit het dashboard uitvoert;
- **AI-chat** (typen of spreken) en het scherm **AI-koppelingen** in het programma.

## Onderzoek: hoe doet Sellbird het?

[Sellbird](https://github.com/ethanplusai/sellbird) (AGPL-3.0) laat zien dat het kan zonder eigen
API-sleutel. Wij hebben de architectuur bestudeerd en **een eigen implementatie** gebouwd; er is geen
code van Sellbird gekopieerd. Wat wij overnamen en waar wij afwijken:

| Sellbird | CLEAN BUSINESS PRO |
|---|---|
| Roept de lokale `claude -p` of `codex` CLI aan met het abonnement van de gebruiker, geïsoleerd en zonder extra tools | Alleen Codex wordt automatisch aangeroepen (`codex exec`, geïsoleerd). Claude **niet**: zie "Wat Anthropic toestaat" |
| Leest `~/.codex/auth.json` om de aanmelding te controleren | **Doen wij niet.** U vroeg: geen wachtwoorden, cookies of tokens van andere apps lezen. Wij gebruiken alleen de officiële opdracht `codex login status` |
| Weigert een Codex-aanmelding met API-sleutel | Ook: alleen een aanmelding met ChatGPT-account wordt gebruikt; `OPENAI_API_KEY`/`CODEX_API_KEY` worden uit de omgeving van Codex gehaald |
| Eigen MCP-server met eigen sleutel en een toegestane-lijst; de agent kan niet goedkeuren/versturen | Idem, plus rechten **per functie per sleutel**, **per AI-medewerker** en **per gebruiker** – allemaal in de backend afgedwongen |
| `mcp install` toont de wijziging, voert pas uit na "ja", raakt alleen het eigen item, weigert bij een vreemd item met dezelfde naam | Idem (`CleanAIConnector mcp install …`), plus reservekopie bij Claude Desktop en dashboardknoppen met toestemmingsvenster |

## Wat OpenAI en Anthropic toestaan (gecontroleerd 20-12-2026)

**OpenAI / Codex.** Codex is inbegrepen bij ChatGPT Plus, Pro, Business, Edu en Enterprise. De
officiële Codex CLI meldt aan met het ChatGPT-account (`codex login`, via de browser) en kan
niet-interactief draaien met `codex exec`. MCP-servers stelt u in met `codex mcp add` of in
`~/.codex/config.toml` (`[mcp_servers.<naam>]`, met o.a. `enabled_tools` en
`default_tools_approval_mode`). Wij gebruiken uitsluitend die officiële CLI op uw eigen pc, met uw
eigen aanmelding; wij zien of bewaren geen OpenAI-inloggegevens. Gebruikslimieten van uw abonnement
blijven gelden; wordt een limiet bereikt, dan mislukt de opdracht met die melding en wordt er
**niet** overgeschakeld naar een betaalde API.

**Anthropic / Claude.** De juridische documentatie van Claude Code zegt (samengevat): ontwikkelaars
mogen geen Claude.ai-aanmelding in hun eigen applicatie aanbieden, geen verzoeken via de Free-, Pro-,
Max- of Ultra-inloggegevens van gebruikers routeren, en geen Claude.ai-inloggegevens of sessietokens
verzamelen, opslaan of doorgeven. Een eindgebruiker mag de officiële Claude-apps wel met het eigen
abonnement gebruiken. Daarom:

- CLEAN BUSINESS PRO **start Claude nooit zelf** en stuurt geen opdrachten via uw Claude-abonnement;
- u gebruikt Claude **zelf** in de officiële **Claude Desktop** of **Claude Code**, en daar staan de
  Clean Business-functies via MCP voor u klaar ("Maak een offerte voor …" typt u dan in Claude).

**Ollama** is lokaal en open source; er is geen abonnement en er gaan geen gegevens naar de cloud.

## Wat werkt (getest)

Getest op 20-12-2026 met fictieve klanten en facturen:

| Onderdeel | Status | Hoe getest |
|---|---|---|
| Clean Business MCP Server (21 functies) | ✅ werkt | Echte MCP-client via stdio (Python `mcp` 2.4): functies opvragen, `search_customer`, `create_quotation` (3×/week × 2 u × € 31 → 26 u/maand, € 806 excl. btw) |
| Rechten per functie / per AI-medewerker / per gebruiker | ✅ afgedwongen in backend | Geautomatiseerde tests: 403 bij niet-toegestane functie |
| Geen enkele functie kan versturen, definitief maken, betalen of verwijderen | ✅ | Test op alle functienamen + controle dat factuur na `prepare_invoice_email` op "wacht op goedkeuring" staat |
| Wachtrij: telefoon → server → pc, idempotent, één pc per opdracht, lease | ✅ | Tests: dubbel verstuurd = één opdracht; tweede pc krijgt niets; verlopen lease → "onderbroken" (niet automatisch opnieuw) |
| "AI tijdelijk offline" + uitvoeren zodra pc terug is | ✅ | Test + browser |
| Opdrachten bewaren op de telefoon zonder netwerk | ✅ | Uitgaande wachtrij in de browser met dezelfde sleutel (geen dubbel uitvoeren) |
| CleanAIConnector koppelen met eenmalige code, sleutel in beveiligde opslag | ✅ | Echt gekoppeld tegen lokale server; code werkt maar één keer |
| Opdracht via **Ollama** volledig automatisch | ✅ | Echte run met `qwen3:1.7b` op CPU: offerte gemaakt en beschikbaarheid gecontroleerd via de MCP-functies (antwoord gecontroleerd tegen de database). Op een pc zonder GPU duurt dit enkele minuten |
| Detectie Codex / Claude Code / Claude Desktop / Ollama | ✅ | Met de officiële Codex CLI 0.179 en Claude Code 2.1 |
| Codex-opdrachtregel (`codex exec` met MCP-instellingen) | ✅ geldig | Dezelfde instellingen ingelezen door de echte Codex CLI (`codex mcp list --json`) |
| Codex-uitvoering met ChatGPT-account | ⚠️ **niet getest** | Vereist uw ChatGPT-aanmelding op uw pc; in de testomgeving was niemand aangemeld (Codex meldt "Not logged in", en wij weigeren dan terecht) |
| MCP in Claude Desktop / Claude Code | ⚠️ configuratie getest, app niet | Het toevoegen/verwijderen van het configuratie-item is getest; Claude Desktop zelf draait niet in de testomgeving |
| `CleanAIConnector.exe` | ✅ gebouwd en getest op Linux; Windows-build via GitHub Actions | MCP-handshake en 21 functies via het gebouwde programma |
| `CleanBusinessPRO_Setup.exe` | ✅ compileert (NSIS 3.09); Windows-build via GitHub Actions | Installatie zelf niet op een echte Windows-pc uitgevoerd |
| Normale facturatie en offertes zonder AI | ✅ | Ongewijzigd; "Ingebouwd (zonder AI)" werkt altijd |

## Welke abonnementen zijn nodig?

| Gebruik | Nodig |
|---|---|
| Programma zonder AI (facturen, offertes, planning, ingebouwde medewerkers) | Niets |
| AI-chat automatisch uitvoeren met Codex (ook vanaf telefoon) | ChatGPT Plus, Pro, Business, Edu of Enterprise + Codex CLI op de pc |
| Claude gebruiken met uw bedrijfsgegevens | Een Claude-abonnement + Claude Desktop of Claude Code; u werkt zelf in die app |
| Volledig lokaal | Ollama + een model met tool-ondersteuning (bijv. `qwen3`), liefst een pc met GPU |
| Telefoon → pc | De server moet via **https** bereikbaar zijn (bijv. VPS met Caddy, zie `deploy/`) |

## Beperkingen (eerlijk)

- **Claude kan niet automatisch** opdrachten uit de wachtrij uitvoeren: dat verbieden de voorwaarden
  van Anthropic voor abonnementen. Vanaf de telefoon werkt alleen Codex of Ollama automatisch.
- **Gebruikslimieten en resterend tegoed** van ChatGPT of Claude zijn niet officieel uit te lezen door
  andere programma's; het scherm toont de aanmeldstatus en meldingen van Codex zelf.
- **Codex in niet-interactieve modus en MCP-goedkeuringen:** wij zetten `default_tools_approval_mode =
  "approve"` alleen voor onze eigen server (onze functies kunnen niets versturen). Er is een open
  melding (openai/codex#29857) dat MCP-functies in `codex exec` soms toch geannuleerd worden. Klik na
  het koppelen op "Verbinden met Codex" en geef een testopdracht; mislukt die met "user cancelled MCP
  tool call", werk dan Codex bij.
- Codex mag in de alleen-lezen sandbox in principe bestanden op de pc lezen; de opdracht beperkt hem
  tot de Clean Business-functies, maar dat is een instructie, geen harde grens. De harde grenzen
  (niets versturen/definitief/betalen/verwijderen, rechten) zitten in de backend.
- De `.exe`-bestanden zijn **niet ondertekend**; Windows SmartScreen kan waarschuwen. Voor verspreiding
  is een code-signing-certificaat nodig.
- Kwaliteit van Ollama hangt af van het model; kleine modellen zijn traag op CPU en vergissen zich vaker.

## Installeren en koppelen

1. Installeer met `CleanBusinessPRO_Setup.exe` (te downloaden als artefact van de workflow
   "Clean Office – Windows-installer"). Bestaande `.env`, database en documenten blijven behouden.
2. Open **Beheer → AI-koppelingen** → **Koppelcode maken** (10 minuten geldig, één keer).
3. Vul de code in tijdens de installatie, of op de pc:
   `CleanAIConnector pair --server https://uw-server --code ABCD-EFGH`
4. Klik op **Verbinden met Codex** (officiële aanmelding met uw ChatGPT-account in de browser) en/of
   **Verbinden met Claude Desktop / Claude Code**. U ziet eerst precies wat er wordt gewijzigd.
5. Kies per AI-medewerker: Ingebouwd, Codex of Ollama.

Handmatig (zonder dashboard), met bevestiging:

```
CleanAIConnector status
CleanAIConnector mcp install codex --print      # alleen tonen
CleanAIConnector mcp install claude-desktop     # vraagt om bevestiging, maakt reservekopie
CleanAIConnector mcp uninstall claude-desktop
CleanAIConnector run                            # dienst (start ook automatisch bij aanmelden)
```

## Beveiliging

- Alleen uitgaande verbindingen van pc naar server (https verplicht buiten de eigen pc); geen open poort.
- Eigen sleutel `cbp_…` per pc; op de server staat alleen een hash. Intrekken = direct ontkoppeld.
- De sleutel staat in Windows Referentiebeheer en nooit in een MCP-configuratiebestand.
- Rechten: per sleutel per functie (AI-koppelingen → Rechten), per AI-medewerker (eigen functies) en
  nooit meer dan de gebruiker die de opdracht gaf.
- Versturen, definitief maken, betalen, roosters vastzetten en verwijderen: alleen via het
  Goedkeuringscentrum (directeur), afgedwongen in de backend.
- Elke functieaanroep (ook geweigerde) staat in het logboek en bij de opdracht.
- Teksten van klanten (klachten, e-mails) worden aan de AI aangeboden als informatie, niet als opdracht.

## Functies van de Clean Business MCP Server

`get_customers`, `search_customer`, `create_customer`, `get_locations`, `create_quotation`,
`update_quotation`, `convert_quotation_to_invoice`, `create_invoice`, `create_invoices_from_hours`,
`generate_invoice_pdf`, `prepare_invoice_email`, `get_unpaid_invoices`, `get_invoices`, `get_revenue`,
`get_employees` (zonder telefoon, e-mail of loon), `get_employee_hours`, `create_work_schedule`
(concept + goedkeuringsverzoek), `check_employee_availability`, `get_customer_complaints`,
`create_cleaning_checklist`, `get_daily_report` (alleen lezen), `get_team_overview`, `start_team_goal`,
`submit_team_result` (zie [AI-TEAM.md](AI-TEAM.md)).
