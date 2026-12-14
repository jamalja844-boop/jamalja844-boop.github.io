---
name: adobe-creative-studio
description: Hoofdskill en router voor Adobe Photoshop, Premiere Pro en After Effects via MCP. Gebruik bij elke creatieve opdracht (poster, banner, social post, video, montage, logo-animatie, motion graphics) om de juiste app, skill en workflow te kiezen en de MCP-verbindingen te controleren.
---
# Adobe Creative Studio

## MCP-servers
| App | MCP-naam | Eerste test |
|---|---|---|
| Photoshop | `photoshop` (128 tools, `photoshop_*`) | `photoshop_ping`, daarna `photoshop_get_version` |
| Premiere Pro | `premiere-pro` (meta-tools: `search_tools`, `get_tool_schema`, `invoke_tool` → ~280 tools) | `verify_premiere_connection` |
| After Effects | `after-effects` (13 tools) | `get-help`, daarna `run-script` met `getProjectInfo` + `get-results` |

## Routering
- Stilstaand beeld (poster, banner, social post, fotobewerking, achtergrond weg) → **photoshop-designer**, **social-media-designer**, **website-image-designer**
- Montage van bestaande clips → **premiere-video-editor**, **youtube-video-editor**
- Animatie, logo, titels, motion graphics → **after-effects-animator**, **logo-animation**
- Complete productie van brief tot export → **automatic-video-production**, **commercial-video-maker**

## Startcontrole
1. Test de verbinding van de benodigde app(s). Faalt die, geef dan de exacte knoppen uit `~/.adobe-mcp/README-ADOBE-KNOPPEN.md`.
2. Vraag ontbrekende input op: bronmateriaal, doelplatform, formaat, deadline en tekst.
3. Maak een kort plan (stappen + outputbestanden) en voer het uit.

## Gedeelde regels (altijd)
- **Huisstijl:** lees `~/.adobe-mcp/brand/brand.json` voor zakelijke projecten van Clean Schoonmaakbedrijf B.V. Kleuren: #13517C (primair), #1B6CA8, #0F4265, accent #14B8A6. Fonts: Poppins SemiBold (koppen), Roboto (tekst). Contact: 030-2378037 · cleanschoonmaakbedrijf.nl.
- **Logo:** gebruik uitsluitend de originele bestanden in `~/.adobe-mcp/brand/logo/` (master-bestand als dat bestaat). Nooit een logo tekenen, genereren, natypen, hertinten of vervormen; alleen proportioneel schalen. Waarschuw als het logo voor het formaat te klein is (website-PNG is 360×142).
- **Originelen beschermen:** open bronfoto's/-video's alleen als kopie of importeer ze; schrijf output naar `~/AdobeStudio/output/<JJJJ-MM-DD>/<project>/` met een nieuwe bestandsnaam. Gebruik nooit *Save* op een bronbestand; overschrijf nooit bestaande bestanden (voeg `-v2`, `-v3` toe).
- **Toestemming:** vraag eerst toestemming voor betaalde diensten (Adobe Firefly generatieve credits, ElevenLabs/TTS-credits, stockmedia) en voor elke publicatie of upload naar sociale media/YouTube.
- **Lokaal:** de Adobe-MCP's draaien lokaal via stdio; de bridges gebruiken alleen lokale bestanden of 127.0.0.1.
- **Controleren:** maak na elke grote stap een preview (Photoshop `photoshop_get_preview`, Premiere frame-export, After Effects render-frame) en bekijk die voordat je verder gaat.

## Integratie met bestaande skills (indien aanwezig)
Kijk in `~/.claude/skills`, `~/.agents/skills` en `~/.codex/skills` (of lees `~/.adobe-mcp/integrations.json`, die de installer schrijft):
- **ffmpeg** — transcoderen, loudness-normalisatie (`loudnorm=I=-14:TP=-1` voor YouTube/social), proxies, en controle met `ffprobe`. Ook de fallback als een Adobe-export faalt.
- **whisperx** — transcriptie met woord-timing → SRT voor ondertitels (Premiere: `import captions`/captions-track; After Effects: tekstlagen). Taal `nl`.
- **remotion** — data-gedreven of sjabloonmatige video's (bv. 20 varianten van één advertentie) die je daarna in Premiere monteert.
- **hyperframes** — HTML→MP4-motion-graphics of effecten op eigen clips als alternatief voor After Effects.
Bestaat een skill niet, ga dan door met de Adobe-MCP's en meld dat kort.
