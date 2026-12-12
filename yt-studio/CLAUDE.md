# CLAUDE.md — onderhoudsgids AI YouTube Automation Studio

Communiceer met de eigenaar in het **Nederlands**, kort en praktisch.

## Harde regels (niet versoepelen)
1. **Geen fictieve integraties of sleutels.** Een provider zonder sleutel is niet geconfigureerd; laat de agent dan
   `SkipStep` met een duidelijke reden geven. Nooit nep-output teruggeven alsof het van een API komt.
2. **Geen betaalde API-aanroep zonder kostengoedkeuring** (`orchestrator/engine.py`). Nieuwe betaalde stappen moeten
   `Agent.estimate()` implementeren en `paid_possible = True` zetten.
3. **Geen publicatie zonder publicatiegoedkeuring**; standaard privé; openbaar vereist `confirm_public`.
   Voeg nooit approve-tools toe aan de MCP-server.
4. Geheimen alleen via `.env` of versleuteld (`security.encrypt`). Nooit loggen, nooit naar de frontend sturen.
5. Projectbudget en maandbudget zijn harde limieten.

## Commando's
```bash
cd backend && . .venv/bin/activate
uvicorn app.main:app --reload            # API (RUN_JOBS_INLINE=true voor dev zonder worker)
rq worker studio --url $REDIS_URL        # worker (productie)
pytest -q                                # vereist Postgres-db studio_test
ruff check app tests
alembic revision --autogenerate -m "…"   # na wijziging in models.py; daarna alembic upgrade head
python -m app.cli check-integrations [--live]

cd frontend
npm run dev | npm run lint (tsc) | npm run build
docker compose up -d --build             # in yt-studio/
```

## Waar zit wat
- Agents: `backend/app/agents/` — volgorde in `agents/__init__.py:PIPELINE`; instructies in `skills/<key>/SKILL.md`
  (frontmatter wordt gestript en de rest als system prompt gebruikt). Gebruik `ctx.llm_json()` voor gestructureerde
  LLM-output (met één automatische JSON-reparatiepoging).
- Providers: `backend/app/providers/` — `raise_for_status` classificeert fouten (retryable: 408/409/425/429/5xx).
  Prijzen staan in `MODELS`; houd ze actueel.
- Anthropic: officiële SDK `anthropic`, streaming, standaardmodel `claude-opus-5-5` met effort `medium` en
  server-side refusal-fallback (`fallbacks="default"`). Wijzig model-ID's alleen naar bestaande ID's.
- Media: `backend/app/media.py` (FFmpeg). Clips krijgen exact de duur van de voice-over per scène; ondertitels
  gebruiken dezelfde duur — wijzig die twee altijd samen.
- Frontend: `frontend/app/(studio)/…`, vertalingen in `lib/i18n.tsx` (nl/en/ar — voeg nieuwe sleutels aan alle drie
  toe), API-types in `lib/api.ts`. Tailwind v4: herbruikbare klassen zijn `@utility` in `app/globals.css`
  (`@apply` van eigen klassen in `@layer components` werkt niet in v4).
- De `/api`-proxy van Next wordt bij **build** vastgelegd (`BACKEND_URL` als build-arg).

## Werkwijze
- Analyseer bestaande code eerst; verander werkende onderdelen niet zonder reden.
- Elke backendwijziging: test toevoegen/aanpassen, `pytest` en `ruff` groen. Frontend: `npm run build` groen.
- Externe HTTP in tests altijd mocken (`httpx.MockTransport`); `tests/fakes.py:FakeLLM` is alleen voor tests.
- Commit nooit `.env`, `backend/data/`, `node_modules/`, `.next/`.
- Deze map staat in een GitHub Pages-repository; `/_config.yml` sluit `yt-studio/` uit van publicatie.
