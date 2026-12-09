# Projectstatus

Laatst bijgewerkt: 9 december 2026, versie 0.1.0.

## Kort

De MVP werkt van begin tot eind: een project aanmaken, laten produceren en een echte MP4 downloaden, via de webapp, de API en MCP. De eerste echte AI-modellen zijn getest op de CPU: Ollama met Qwen 2.5 3B schrijft het script en storyboard, en Whisper small bepaalt de timing van de ondertitels. Beelden, video, stem en muziek met AI zijn nog niet tegen draaiende modellen getest, omdat daarvoor een GPU of een betaalde API nodig is. Die stappen draaien nu met de lokale terugvallen (FFmpeg-beelden met beweging, eSpeak-stem).

## Wat is echt getest

| Onderdeel | Hoe getest | Resultaat |
| --- | --- | --- |
| Volledige productie zonder AI-modellen | Pytest en handmatig via webapp | MP4 1280x720, H.264 + AAC, met Ken Burns-beweging, stem en ondertitels; frame visueel gecontroleerd |
| Ollama (echt) | Provider toegevoegd in de app, model `qwen2.5:3b` (1,9 GB) geïnstalleerd met de installatieknop van de app | Werkt. Schreef script en storyboard van 5 scènes voor een Nederlandse video van 30 s |
| Whisper small (echt) | faster-whisper 1.2.1 op de CPU | Werkt. Ondertitels volgen de echte spraak: start, pauzes en einde |
| Hervatten na fout | Echte mislukte taak hervat via de app | Alleen de ontbrekende stappen draaiden opnieuw; de 5 klare scènes werden overgeslagen |
| Docker-stack (PostgreSQL, API, worker) | `docker compose up`, project gemaakt via API | MP4 van 10 s, 720p, H.264 + AAC |
| Installatiescript | In een lege map, met lokaal image | Stack draait, admin kan inloggen (ook met `|` en `&` in het wachtwoord) |
| Updater | Echte containers | Update 0.1.0 naar 0.1.1 werkt; kapotte 0.1.2 wordt automatisch teruggedraaid inclusief database; rollback aangevraagd uit het beheerscherm wordt uitgevoerd |
| Back-up | `backup.sh` | Database-dump en media-archief |
| Wachtrij | Pytest | Hervatten vanaf checkpoint, vastgelopen taken opnieuw in de rij, budgetblokkade, annuleren |
| MCP-server | Echte MCP-client over HTTP en stdio | 15 tools; project maken, produceren, scène bewerken en opnieuw maken; zonder token 401 |
| MCP-client | Tegen de eigen server, HTTP en stdio | Tools ophalen en aanroepen; import van Claude-, VS Code- en Codex-configuraties |
| Voortgang tijdens het maken | Playwright tegen echte API, worker en Ollama | Toont stap, percentage, verstreken en resterende tijd en de laatste logregels; plek in de wachtrij; tijdstip van een nieuwe poging; waarschuwing met oplossing als er geen worker draait |
| Piper-stemmen standaard aanwezig | Echte app: stem geïnstalleerd met de knop op AI-modellen, daarna video gemaakt zonder stemkeuze | Piper werd automatisch gekozen in plaats van eSpeak. Nog niet gedownloade stemmen worden nooit als standaard gekozen |
| Duur (CPU, geen GPU) | Echte productie, 30 s verticaal, 5 scènes, Qwen 2.5 3B + Piper + Whisper small | Storyboard 39 s; scènes, montage en export 36 s. Eerste keer langer doordat Whisper zijn model laadt |
| Webapp | Playwright, desktop en mobiel | Alle schermen laden zonder fouten; beheertabbladen werken |
| Beveiliging | Pytest | Inlogblokkade na 5 pogingen, rollen, versleutelde sleutels, ondertekende media-links |
| Migraties | Alembic | Upgrade en downgrade |
| Workflows en scripts | actionlint, shellcheck, `docker compose config` | Geen fouten |

Testaantallen: 37 backend-tests, 10 frontend-tests.

### Wat de echte AI-test opleverde

- faster-whisper 1.2.1 werkt niet met PyAV 19 (`metadata_errors`). De app decodeert de audio nu zelf met FFmpeg, waardoor dat probleem niet meer kan optreden.
- Whisper verstond de eSpeak-robotstem slecht ("Bij een markenholing in Den Nist"). De ondertitels gebruiken nu altijd de tekst uit het script; Whisper bepaalt alleen wanneer die in beeld komt. De eigen tekst van Whisper wordt alleen gebruikt als er geen script is.
- Qwen 2.5 3B is klein: het Nederlands is soms vreemd ("Het vliegtje heeft een lange, houten lucht") en bevat typfouten. Voor goede scripts is een groter model nodig, bijvoorbeeld `qwen2.5:14b` op een GPU, of een API-model zoals Claude. De app laat je dat per project kiezen.
- Hugging Face levert modellen via een eigen CDN. Wie de app achter een strikte firewall draait, moet naast `huggingface.co` ook `cas-server.xethub.hf.co`, `cas-bridge.xethub.hf.co`, `transfer.xethub.hf.co` en `us.aws.cdn.hf.co` toestaan. Voor Ollama zijn dat `registry.ollama.ai` en zijn opslaghost.

## Gebouwd maar nog niet tegen de echte dienst getest

- Lichte ComfyUI-workflows voor laptops: SDXL-Turbo (tekst-naar-beeld) en LTX-Video beeld-naar-video. Alle nodes en invoernamen zijn gecontroleerd tegen de ComfyUI-broncode van 8 december 2026; nog niet gedraaid. Bedoeld voor ComfyUI Desktop met AMD ROCm op Windows (bijvoorbeeld Radeon 890M), aangesproken via `http://host.docker.internal:8188`.

- ComfyUI-workflows voor FLUX, Wan 2.1 (tekst en beeld naar video), LTX-Video en ESRGAN. De nodenamen zijn gecontroleerd in de actuele ComfyUI-broncode, maar de workflows hebben nog niet op een GPU gedraaid.
- Replicate, fal, ElevenLabs (stem en muziek), OpenAI-compatibele servers, Anthropic
- Piper
- RunPod-API v2 en Vast.ai (pods starten, aanbiedingen zoeken)
- GitHub Actions: de workflows zijn gevalideerd, maar hebben nog niet op GitHub gedraaid
- Het echte Docker-image in GitHub Actions. Lokaal kon Debian niet bereikt worden; het image is daarom getest met dezelfde opbouw op Ubuntu.

## Volgende stappen

1. **Eigen repository:** de app staat nu in de map `ai-video-studio-pro/` op branch `claude/ai-video-studio-pro-q691u3` van `jamalja844-boop.github.io`, omdat de privérepository niet automatisch kon worden aangemaakt. Na het aanmaken van `ai-video-studio-pro` wordt deze map de root van die repository (met `git subtree`), zodat de workflows daar draaien.
2. **Betere stem zonder GPU (vraagt toestemming: download van ongeveer 60 MB):** een Nederlandse Piper-stem in plaats van eSpeak.
3. **GPU-test (vraagt toestemming: kosten):** een korte RunPod-sessie met ComfyUI om de FLUX-, Wan- en LTX-workflows te draaien en een video van 1 minuut met echte AI-beelden te maken.
4. Daarna lange video's (5 tot 15 minuten) met echte modellen doorlopen en de tijdlijn en het hervatten op die schaal controleren.

## Bekende beperkingen

- Personageconsistentie gebruikt dezelfde beschrijving, een vaste seed en een referentiebeeld. Echte identiteitsbehoud (zoals IP-Adapter of een LoRA) vraagt een eigen ComfyUI-workflow.
- Een handmatige rollback naar een versie met een ouder databaseschema is alleen veilig als er tussendoor geen migraties waren. Bij een automatische rollback na een mislukte update wordt de database altijd teruggezet.
- GitHub Pages voor een privérepository vraagt een betaald GitHub-abonnement.
