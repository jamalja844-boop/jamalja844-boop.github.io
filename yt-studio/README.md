# AI YouTube Automation Studio

Multi-agent platform om meerdere YouTube-kanalen te beheren, video's te produceren, te analyseren en te laten groeien —
met **menselijke goedkeuring vóór elke betaalde API-aanroep en vóór elke publicatie**.

| Laag | Technologie |
|---|---|
| Dashboard | Next.js 15, React 19, TypeScript, Tailwind CSS v4 — NL / EN / AR (RTL) |
| API | Python 3.12+, FastAPI, SQLAlchemy 2, Alembic |
| Opslag / wachtrij | PostgreSQL 16, Redis 7 + RQ-worker |
| Media | FFmpeg (Ken Burns-clips, ondertitels, mix), espeak-ng, Pillow |
| Integraties | Anthropic, OpenAI, Gemini, ElevenLabs, Ollama, YouTube Data/Analytics API + OAuth, MCP-server |
| Deploy | Docker Compose |

## Wat het doet

1. **Kanalen** toevoegen (en via OAuth koppelen aan YouTube).
2. **Project** starten: onderwerp, taal, short/long, eigen script (optioneel), AI-model per taak, budget.
3. De **orchestrator** voert 16 agents uit (elk met een eigen `skills/<agent>/SKILL.md`):
   strategie → niche → concurrentie → viraal → script → storyboard → beelden → voice-over → videogeneratie →
   montage → thumbnail → monetisatie → SEO → kwaliteitscontrole → publicatie → analytics.
4. **Kostengoedkeuring**: zodra een stap betaalde API's zou aanroepen, pauzeert de run met een schatting.
5. **Publicatiegoedkeuring**: niets gaat naar YouTube zonder jouw akkoord; standaard *privé*, openbaar vereist extra bevestiging.
6. **Resultaten**: MP4 met ingebrande ondertitels, thumbnail, metadata, QC-rapport, logboek en kosten per stap.

Zonder API-sleutels werkt de volledige productieketen al met gratis lokale providers (ontwerpkaarten + espeak-ng
+ FFmpeg) op basis van een eigen script. LLM-afhankelijke agents worden dan eerlijk als *overgeslagen* gemarkeerd.

## Snel starten (Docker)

```bash
cd yt-studio
cp .env.example .env
docker compose run --rm --no-deps api python -m app.cli gen-key   # plak de uitvoer in .env
# vul ADMIN_EMAIL en ADMIN_PASSWORD in
docker compose up -d --build
```

Open http://localhost:3000 en log in met het beheerdersaccount.
Uitgebreide instructies (ook lokaal zonder Docker): [docs/INSTALLATIE.md](docs/INSTALLATIE.md).

## Documentatie

- [docs/INSTALLATIE.md](docs/INSTALLATIE.md) — installatie, configuratie, YouTube-koppeling
- [docs/ARCHITECTUUR.md](docs/ARCHITECTUUR.md) — componenten, pipeline, datamodel, uitbreiden
- [docs/INTEGRATIES.md](docs/INTEGRATIES.md) — welke API's/MCP-servers echt beschikbaar zijn en hoe je ze activeert
- [docs/BEVEILIGING.md](docs/BEVEILIGING.md) — authenticatie, versleuteling, goedkeuringen, kostenlimieten
- [CLAUDE.md](CLAUDE.md) — onderhoudsgids voor ontwikkelaars en AI-assistenten
