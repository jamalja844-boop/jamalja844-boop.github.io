---
name: youtube-video-editor
description: YouTube-video's en Shorts monteren in Premiere Pro: hook, jump cuts, B-roll, ondertitels, intro/outro, eindscherm, thumbnail en exportinstellingen voor YouTube in Full HD of 4K.
---
# YouTube Video Editor

1. **Hook** in de eerste 5 s; haal stiltes weg (jump cuts) op basis van de WhisperX-timestamps of audio-niveaus.
2. **B-roll** om de 5–10 s; zoom-ins (105–115%) als variatie bij talking-head.
3. **Intro** ≤ 5 s (logo-sting uit **logo-animation**); **eindscherm** 10–20 s, 16:9 met vrije vakken voor de YouTube-elementen.
4. **Ondertitels**: SRT apart uploaden én eventueel ingebrand voor Shorts.
5. **Audio** −14 LUFS, true peak −1 dBTP.
6. **Export**: H.264, 1080p (16 Mbps) of 2160p (45–60 Mbps), dezelfde fps als de bron, AAC 320 kbps. Shorts: 1080×1920, ≤ 60 s.
7. **Thumbnail** via **social-media-designer** (1280×720, < 2 MB).
8. Geef een titel-, beschrijving- en hoofdstukvoorstel. Uploaden gebeurt **alleen met toestemming**.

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
