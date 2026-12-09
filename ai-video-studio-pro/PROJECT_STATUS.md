# Projectstatus

Laatst bijgewerkt: 9 december 2026, versie 0.1.0.

## Kort

De MVP werkt van begin tot eind: een project aanmaken, laten produceren en een echte MP4 downloaden, via de webapp, de API en MCP. Dat is getest met de lokale terugvallen (FFmpeg-beelden met beweging, eSpeak-stem, ingebrande ondertiteling). De koppelingen met echte AI-modellen zijn gebouwd volgens de actuele officiële documentatie en getest tegen nagebootste antwoorden, maar nog niet tegen draaiende modellen: in de bouwomgeving was geen GPU en waren geen AI-servers of API-sleutels beschikbaar.

## Wat is echt getest

| Onderdeel | Hoe getest | Resultaat |
| --- | --- | --- |
| Volledige productie zonder AI-modellen | Pytest en handmatig via webapp | MP4 1280x720, H.264 + AAC, met Ken Burns-beweging, stem en ondertitels; frame visueel gecontroleerd |
| Docker-stack (PostgreSQL, API, worker) | `docker compose up`, project gemaakt via API | MP4 van 10 s, 720p, H.264 + AAC |
| Installatiescript | In een lege map, met lokaal image | Stack draait, admin kan inloggen (ook met `|` en `&` in het wachtwoord) |
| Updater | Echte containers | Update 0.1.0 naar 0.1.1 werkt; kapotte 0.1.2 wordt automatisch teruggedraaid inclusief database; rollback aangevraagd uit het beheerscherm wordt uitgevoerd |
| Back-up | `backup.sh` | Database-dump en media-archief |
| Wachtrij | Pytest | Hervatten vanaf checkpoint, vastgelopen taken opnieuw in de rij, budgetblokkade, annuleren |
| MCP-server | Echte MCP-client over HTTP en stdio | 15 tools; project maken, produceren, scène bewerken en opnieuw maken; zonder token 401 |
| MCP-client | Tegen de eigen server, HTTP en stdio | Tools ophalen en aanroepen; import van Claude-, VS Code- en Codex-configuraties |
| Webapp | Playwright, desktop en mobiel | Alle schermen laden zonder fouten; beheertabbladen werken |
| Beveiliging | Pytest | Inlogblokkade na 5 pogingen, rollen, versleutelde sleutels, ondertekende media-links |
| Migraties | Alembic | Upgrade en downgrade |
| Workflows en scripts | actionlint, shellcheck, `docker compose config` | Geen fouten |

Testaantallen: 30 backend-tests, 7 frontend-tests.

## Gebouwd maar nog niet tegen de echte dienst getest

- Ollama (tekst, modellen installeren)
- ComfyUI-workflows voor FLUX, Wan 2.1 (tekst en beeld naar video), LTX-Video en ESRGAN. De nodenamen zijn gecontroleerd in de actuele ComfyUI-broncode, maar de workflows hebben nog niet op een GPU gedraaid.
- Replicate, fal, ElevenLabs (stem en muziek), OpenAI-compatibele servers, Anthropic
- Piper en faster-whisper
- RunPod-API v2 en Vast.ai (pods starten, aanbiedingen zoeken)
- GitHub Actions: de workflows zijn gevalideerd, maar hebben nog niet op GitHub gedraaid
- Het echte Docker-image in GitHub Actions. Lokaal kon Debian niet bereikt worden; het image is daarom getest met dezelfde opbouw op Ubuntu.

## Volgende stappen

1. **Eigen repository:** de app staat nu in de map `ai-video-studio-pro/` op branch `claude/ai-video-studio-pro-q691u3` van `jamalja844-boop.github.io`, omdat de privérepository niet automatisch kon worden aangemaakt. Na het aanmaken van `ai-video-studio-pro` wordt deze map de root van die repository (met `git subtree`), zodat de workflows daar draaien.
2. **Echte AI-test (vraagt toestemming: grote downloads):** Ollama met een klein model (ongeveer 2 GB) voor script en storyboard, en faster-whisper small (ongeveer 500 MB) voor ondertitels. Dat kan op de CPU.
3. **GPU-test (vraagt toestemming: kosten):** een korte RunPod-sessie met ComfyUI om de FLUX-, Wan- en LTX-workflows te draaien en een video van 1 minuut met echte AI-beelden te maken.
4. Daarna lange video's (5 tot 15 minuten) met echte modellen doorlopen en de tijdlijn en het hervatten op die schaal controleren.

## Bekende beperkingen

- Personageconsistentie gebruikt dezelfde beschrijving, een vaste seed en een referentiebeeld. Echte identiteitsbehoud (zoals IP-Adapter of een LoRA) vraagt een eigen ComfyUI-workflow.
- Een handmatige rollback naar een versie met een ouder databaseschema is alleen veilig als er tussendoor geen migraties waren. Bij een automatische rollback na een mislukte update wordt de database altijd teruggezet.
- GitHub Pages voor een privérepository vraagt een betaald GitHub-abonnement.
