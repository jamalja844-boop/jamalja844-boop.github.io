# AI Video Studio Pro

Een webapplicatie die van een onderwerp een complete video maakt: script, storyboard, beelden, videoclips, stem, muziek en ondertiteling, gemonteerd tot één MP4 van 5 seconden tot 15 minuten. Je kiest zelf welke AI-modellen elke stap uitvoeren: lokaal (Ollama, ComfyUI met Wan, LTX en FLUX, Whisper, Piper), op een gehuurde GPU (RunPod, Vast.ai) of via een officiële API (Replicate, fal, ElevenLabs, OpenAI-compatibel, Anthropic). Alles is ook te bedienen via MCP, vanuit Claude Code, Codex of een andere MCP-client.

Wat er nu werkt en wat nog niet getest is met echte AI-modellen, staat in [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Onderdelen

| Map | Wat |
| --- | --- |
| `backend/` | FastAPI-API, videopijplijn, wachtrij-worker, MCP-server en -client, PostgreSQL via SQLAlchemy en Alembic |
| `frontend/` | React 19, TypeScript, Tailwind CSS 4. Werkt op desktop, tablet en telefoon |
| `scripts/` | Installatie (Linux, macOS, Windows), updates met automatische rollback, back-ups, versiebeheer |
| `.github/workflows/` | Tests, Docker-image naar GHCR, releases, GitHub Pages, deploy naar je server |
| `.devcontainer/` | Volledige ontwikkelomgeving voor GitHub Codespaces en VS Code |

## Installeren met Docker (aanbevolen)

Nodig: Docker met Docker Compose v2, `curl` en `jq`.

```bash
git clone https://github.com/jamalja844-boop/ai-video-studio-pro.git
cd ai-video-studio-pro
./scripts/install.sh --email jij@example.com
```

Het script maakt een `.env` met willekeurige geheimen, haalt het image op uit GitHub Container Registry, start PostgreSQL, de API en de worker, en wacht tot de app gezond is. Open daarna http://localhost:8000.

- Windows met Docker Desktop: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`
- Zelf bouwen in plaats van ophalen: `./scripts/install.sh --build`
- Is het image privé, log dan eerst in: `docker login ghcr.io` met een token met `read:packages`.
- Met een NVIDIA-GPU kun je Ollama en ComfyUI meestarten: `docker compose --profile ollama --profile comfyui up -d`. Voeg ze daarna in de app toe onder AI-modellen met de adressen `http://ollama:11434` en `http://comfyui:8188`.

### Op een server met een eigen domein

1. Installeer zoals hierboven (als root, dan wordt ook de update-timer ingesteld).
2. Zet er een reverse proxy met HTTPS voor, bijvoorbeeld Caddy:
   ```
   studio.jouwdomein.nl {
       reverse_proxy 127.0.0.1:8000
   }
   ```
3. Laat de poort van de app op `127.0.0.1` staan (`AVS_BIND` in `.env`), zodat alleen de proxy erbij kan.

### Alleen de webapp op GitHub Pages

De webapp is statisch en kan op GitHub Pages staan. De API, de worker en de MCP-server draaien op je eigen server. Zet de repository-variabele `AVS_API_URL` op het HTTPS-adres van je server en voeg het Pages-adres toe aan `AVS_CORS_ORIGINS` in de `.env` op de server. Gebruikers kunnen het serveradres ook op het inlogscherm invullen. GitHub Pages voor een privérepository vraagt een betaald GitHub-abonnement.

## Lokaal ontwikkelen zonder Docker

Nodig: Python 3.12 of nieuwer, Node 22, PostgreSQL 16 of nieuwer, FFmpeg en eSpeak NG.

```bash
createdb avs && createdb avs_test
cd backend && pip install -e ".[dev]"
export AVS_DATABASE_URL=postgresql+psycopg://USER:WACHTWOORD@localhost:5432/avs
uvicorn app.main:app --reload          # API en MCP op :8000, migraties draaien automatisch
python -m app.worker                   # in een tweede terminal
cd ../frontend && npm ci && npm run dev  # webapp op :5173
```

Of open de repository in GitHub Codespaces: de devcontainer installeert alles en start PostgreSQL.

Tests: `cd backend && pytest -q` en `cd frontend && npm test`.

## Een video maken

1. Ga naar **Nieuwe video**. Vul het onderwerp in (of je eigen script), de lengte, taal, stijl, resolutie en beeldverhouding.
2. Kies per stap een AI-model. Zonder modellen werkt de studio ook, met lokale terugvallen zonder AI: je script wordt in scènes verdeeld, beelden worden titelkaarten met Ken Burns-beweging en de stem is eSpeak. Zo kun je de hele keten testen voordat je modellen koppelt.
3. **Video volledig maken** zet een productietaak in de wachtrij. De voortgang zie je per scène op de tijdlijn.
4. Pas daarna scènes aan (tekst, prompt, duur, eigen beeld of video) en maak alleen die scène opnieuw.
5. Download de MP4. 4K-export kan met lanczos-opschaling of met een AI-upscalemodel.

### Kosten en budget

Elke betaalde stap heeft een kostenschatting. Een taak met kosten start alleen als de schatting binnen het goedgekeurde projectbudget én de maandlimiet valt. Anders wacht de taak op goedkeuring. De maandlimiet staat standaard op $0, dus zonder jouw instelling start er niets betaalds. Tijdens het werk worden de werkelijke kosten opnieuw gecontroleerd en stopt de taak bij overschrijding.

## AI-modellen en GPU's

Onder **AI-modellen** voeg je providers toe (Ollama, ComfyUI, Replicate, fal, ElevenLabs, een OpenAI-compatibele server, Anthropic, Piper, Whisper of een eigen HTTP-JSON-dienst) en daarbinnen modellen per functie: tekst, tekst-naar-beeld, tekst-naar-video, beeld-naar-video, video-naar-video, stem, muziek, transcriptie en upscaling. Voor ComfyUI zijn workflows meegeleverd voor FLUX, SDXL-Turbo, Wan 2.1 (tekst en beeld naar video), LTX-Video (tekst en beeld naar video) en ESRGAN-upscaling. Ollama-modellen en Piper-stemmen kun je vanuit de app installeren en bijwerken.

### Laptop met een AMD-chip (bijvoorbeeld Radeon 890M) onder Windows

Docker kan een AMD-videochip onder Windows niet gebruiken. Draai ComfyUI daarom los van Docker, direct op Windows, en laat de app ermee praten:

1. Installeer [ComfyUI Desktop](https://www.comfy.org/download). Sinds versie 0.7.0 kiest het installatieprogramma AMD ROCm vanzelf voor ondersteunde Radeon-GPU's en Ryzen AI-processors.
2. Zet in ComfyUI bij de serverinstellingen de poort op `8188`, want de studio gebruikt al poort 8000.
3. Download in ComfyUI de modellen voor de workflows die je wilt gebruiken:
   - `sd_xl_turbo_1.0_fp16.safetensors` in `models/checkpoints`, voor foto's;
   - `ltx-video-2b-v0.9.5.safetensors` in `models/checkpoints` en een T5-tekstencoder in `models/text_encoders`, voor beweging.
4. Voeg in de studio onder **AI-modellen** een ComfyUI-provider toe met het adres `http://host.docker.internal:8188`. Voeg daaronder de modellen toe met de workflows `sdxl_turbo_t2i` (tekst-naar-beeld) en `ltxv_i2v` (beeld-naar-video).
5. Kies ze per project bij **Beeld** en **Video**.

Gebruik je een kleinere tekstencoder dan `t5xxl_fp16.safetensors`, bijvoorbeeld een fp8-versie, zet dan in de modelparameters `{"overrides": {"text_encoder": "<bestandsnaam>"}}`. Een geïntegreerde chip deelt het werkgeheugen met Windows. Foto's gaan daarom redelijk snel, maar een videoclip kan vele minuten duren.

Onder **GPU's** zie je de hardware van de server, koppel je GPU-servers en zie je welke modellen op welke GPU passen. RunPod-pods start je alleen na een expliciete bevestiging van de kosten; Vast.ai-aanbiedingen kun je vergelijken.

API-sleutels sla je op onder **Beheer > API-sleutels**. Ze worden versleuteld bewaard en nooit teruggetoond. In providerinstellingen verwijs je ernaar met `secret:<naam>`.

Een eigen provider toevoegen: zet een Python-bestand in `backend/plugins/` met een subklasse van `BaseProvider` (zie `backend/plugins/example_echo_tts.py.example`).

## MCP

De studio is zelf een MCP-server met 15 tools: modellen en projecten opvragen, een project maken en aanpassen, scènes bewerken, kosten schatten en budget goedkeuren, storyboard maken, video produceren, scène opnieuw maken, exporteren en taken volgen of annuleren. Maak onder **Account** een API-token aan en kopieer onder **MCP** de configuratie voor je client.

Claude Code (HTTP):
```bash
claude mcp add --transport http ai-video-studio https://studio.jouwdomein.nl/mcp --header "Authorization: Bearer avs_..."
```

Codex (`~/.codex/config.toml`) of een andere client zonder HTTP-ondersteuning kan de stdio-variant gebruiken op de server zelf: `python -m app.mcp.stdio` met `AVS_MCP_TOKEN` en `AVS_DATABASE_URL` in de omgeving.

Daarnaast is de studio een MCP-client: onder **MCP** voeg je externe servers toe of importeer je een configuratie uit Claude, Cursor, VS Code of Codex, test je de verbinding, zet je tools aan of uit en roep je ze aan.

## Updates, versies en rollback

- **Release maken:** Actions > Release > Run workflow, kies patch, minor of major. De workflow verhoogt de versie in alle bestanden, maakt de tag, draait de tests, bouwt het image voor amd64 en arm64 en publiceert de release. Handmatig taggen (`vX.Y.Z`) kan ook.
- **Server bijwerken:** vanuit **Beheer > Updates** (de update-timer op de server voert het uit), met Actions > Deploy to server, of op de server met `./scripts/updater.sh deploy 0.2.0`.
- **Veilig:** voor elke wissel wordt de database geback-upt. Wordt de nieuwe versie niet binnen twee minuten gezond, dan zet de updater de vorige versie en de database automatisch terug.
- **Terugzetten:** `./scripts/updater.sh rollback 0.1.0` of via het beheerscherm.
- **Back-up:** `./scripts/backup.sh` (database en media) naar `data/backups`.

## Geheimen en GitHub Secrets

Er staan geen wachtwoorden of sleutels in de code. Op de server staan ze in `.env` (niet in git). Voor deployment gebruik je GitHub Secrets in de omgeving `production`: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_PATH` en optioneel `GHCR_PULL_TOKEN`. Zet `AVS_AUTO_DEPLOY=true` als repository-variabele om elke release automatisch uit te rollen.

## Gebruikers en licenties

Rollen: beheerder, editor en kijker. Na vijf mislukte inlogpogingen wordt een account 15 minuten geblokkeerd. Zet onder **Beheer > Budget en instellingen** commerciële distributie aan om softwarelicenties uit te geven: met Ed25519 ondertekend en offline te controleren met de publieke sleutel.

## API

De volledige API-documentatie staat op `/api/docs` van je installatie.
