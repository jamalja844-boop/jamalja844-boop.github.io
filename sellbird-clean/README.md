# Sellbird voor Clean Schoonmaakbedrijf B.V.

Acquisitie-assistent op basis van [Sellbird](https://github.com/ethanplusai/sellbird) (open source, AGPL-3.0, versie 0.5.0, commit `b9787e4`).
Sellbird vindt zakelijke klanten via openbare bronnen, analyseert hun website, beoordeelt de kans,
ontdubbelt, schrijft Nederlandstalige conceptmails en beheert reacties. Het denkt via uw bestaande
**Claude Pro/Max**- of **ChatGPT**-abonnement (Claude Code of Codex): geen betaalde API nodig.

## Inhoud van deze map

| Pad | Wat |
|---|---|
| `install.sh` | Installeert Sellbird, past de Nederlandse aanpassingen toe en plaatst de configuratie |
| `config/sellbird.local.yaml` | Bedrijfsprofiel, doelgroepen, werkgebieden, aanbod, verzendregels |
| `skills/email_rules.md` | Regels voor korte, persoonlijke Nederlandstalige e-mails (u-vorm) |
| `skills/product_knowledge.md` | Diensten en sterke punten van Clean |
| `patches/0001-nederlandse-ondersteuning.patch` | Nederlandse afmeldwoorden + zoekcategorieën (tandarts, huisarts, school, kinderopvang, hotel, VvE, logistiek, kantoren) |
| `scripts/demo_data.py` / `seed_sellbird.py` | Fictieve testdata (alleen `.example`-domeinen) maken en in Sellbird laden |
| `dashboard/index.html` | Nederlandstalig dashboard: overzicht, leads, outbox, offertes (kanban), statistieken, export naar Excel/CSV |
| `windows/` | Windows-programma: launcher (`app.py`), PyInstaller-spec, Inno Setup-installer; gebouwd door `.github/workflows/clean-sales-windows.yml` |

## Windows-programma: Clean Sales.exe (aanbevolen)

Geen terminal of commando's: installeren, dubbelklikken, klaar.

1. Download **CleanSales-Setup.exe**: GitHub → tabblad *Actions* → *Clean Sales Windows-programma* → laatste groene run → *Artifacts* → `CleanSales-Setup`.
2. Start de installer. Windows SmartScreen kan waarschuwen (het programma is nog niet digitaal ondertekend): kies *Meer informatie* → *Toch uitvoeren*.
3. Installeer eenmalig **Claude Code voor Windows** en log in met uw Claude-abonnement. Zonder Claude werkt het dashboard wel, maar schrijft de AI geen e-mails.
4. Open **Clean Sales** via het bureaublad. Het dashboard opent in een eigen venster; Sellbird draait op de achtergrond, alleen op uw eigen pc.
5. Ga naar *Instellingen* om Gmail/Outlook en een e-mailverificatiedienst te koppelen. Sleutels worden lokaal opgeslagen (`%LOCALAPPDATA%\CleanSales\.env`), nooit online.

Verzenden staat standaard **op pauze** en elke e-mail vraagt uw goedkeuring.
Uw gegevens staan in `%LOCALAPPDATA%\CleanSales` en blijven bewaard bij verwijderen of bijwerken.

Beperkingen: Codex wordt door Sellbird niet op Windows ondersteund (alleen Claude). NVIDIA-modellen zijn (nog) geen AI-bron in Sellbird.

## Installeren (eigen Mac of Linux-computer)

```bash
git clone https://github.com/jamalja844-boop/jamalja844-boop.github.io.git
cd jamalja844-boop.github.io/sellbird-clean
./install.sh --demo                 # Claude Code
./install.sh --demo --brain codex   # of: Codex (ChatGPT-abonnement)
```

Vereist: Python 3.11+, Git, en `claude login` (Claude Code) of Codex CLI **0.159.3** met `codex login`.
Windows: gebruik Claude Code (Codex wordt door Sellbird op Windows niet ondersteund).

## Claude Code en Codex koppelen

```bash
cd ~/sellbird && source .venv/bin/activate
sellbird connect            # voegt Sellbird toe aan Claude Code, Claude desktop en Codex
```
Vraag daarna in Claude Code of Codex: *"Open Sellbird"* of *"Wat moet ik vandaag doen?"*.
In de configuratie van de agent komt alleen het startcommando, nooit een sleutel.

## Gmail of Outlook koppelen (voorbereid)

- **Gmail / Google Workspace**: Google Cloud → Gmail API → OAuth-client (Desktop) → `GMAIL_CLIENT_ID`/`GMAIL_CLIENT_SECRET` in `.env` → `sellbird gmail auth`.
- **Outlook / Microsoft 365**: Entra ID → App registration → `M365_CLIENT_ID`/`M365_TENANT_ID` in `.env`, `provider: microsoft` → `sellbird microsoft auth`.
- Advies: verstuur vanaf een **apart domein** met SPF/DKIM/DMARC en warm de mailbox 14 dagen op (`sellbird warmup`).

## Beveiliging

- Sleutels staan alleen in `~/sellbird/.env` (rechten 600, uitgesloten van Git). Deze map bevat geen geheimen.
- Elke e-mail wacht op uw goedkeuring (`require_approval: true`); `sellbird sending pause` stopt alles direct.
- Afmeldingen als "afmelden", "geen interesse", "nee bedankt" worden direct gehonoreerd.
- Het Sellbird-dashboard luistert alleen op `127.0.0.1` met een privé-inloglink.

## Werkwijze testen → live

1. `./install.sh --demo` laadt 31 fictieve bedrijven (38 ruwe resultaten, 7 dubbelingen verwijderd); verzenden staat op pauze.
2. Controleer conceptmails in `sellbird dashboard` of `dashboard/index.html`.
3. Live zoeken (gratis, OpenStreetMap): `sellbird discover --estimate`, daarna `sellbird discover`.
4. Exporteren: `sellbird export` (CSV) of de Excel-knop in het dashboard; importeer die CSV in het Nederlandse dashboard.
5. Pas na mailbox-koppeling en warmup: `sellbird sending resume` en `sellbird run`.

## Juridisch (kort)

- Sellbird valt onder **AGPL-3.0**: intern gebruik en aanpassen is vrij. Biedt u een aangepaste versie als dienst aan anderen aan, dan moet u de broncode beschikbaar stellen.
- Koude e-mail aan bedrijven: neem in Nederland een duidelijke afmeldmogelijkheid op (staat in de config) en wees voorzichtig met eenmanszaken en persoonlijke adressen (AVG / Telecommunicatiewet art. 11.7). De optionele Precleared-check (`compliance.precleared`, land NL) helpt per adres.
