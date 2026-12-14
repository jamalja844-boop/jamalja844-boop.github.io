---
name: premiere-video-editor
description: Videomontage in Adobe Premiere Pro via de premiere-pro MCP: clips importeren, inkorten, combineren, overgangen, ondertitels, voice-over, kleurcorrectie, audio en Full HD/4K-export.
---
# Premiere Video Editor

## Werken met de MCP
De server heeft meta-tools: zoek met `search_tools` (bv. "transition", "lumetri", "export"), lees het schema met `get_tool_schema`, voer uit met `invoke_tool`. Begin altijd met `verify_premiere_connection`. Lees de resource `premiere://config/get_instructions` voordat je een project wijzigt.

## Workflow
1. Werk in een **nieuw** project of in een nieuwe sequence `<project>-v1`. Wijzig nooit een bestaande montage zonder te dupliceren.
2. Importeer media (originelen blijven onaangetast; Premiere verwijst er alleen naar).
3. Sequence-instellingen: 1920×1080 of 3840×2160 voor YouTube; 1080×1920 voor TikTok/Reels/Shorts; 25 fps (NL/PAL) tenzij het bronmateriaal anders is.
4. Ruwe montage: in-/uitpunten, clips knippen en samenvoegen, J/L-cuts bij spraak.
5. Overgangen: kort en spaarzaam (cross dissolve 8–12 frames; dip to white past bij "schoon").
6. Kleur: Lumetri, eerst de basiscorrectie (witbalans, belichting), daarna een subtiele look. Huidtinten moeten natuurlijk blijven.
7. Audio: dialoog rond −12 dBFS, muziek −24 tot −18 dBFS onder spraak (ducking); eindmix −14 LUFS (online).
8. Ondertitels: transcribeer met WhisperX (taal `nl`) → SRT → importeer als captions-track; huisstijl wit op een balk van #0F4265 met 80% dekking.
9. Voice-over: een eigen opname, of TTS **alleen na toestemming** (betaald). Plaats die op een aparte audiotrack.
10. Export: H.264 High, Full HD 16–20 Mbps of 4K 45–60 Mbps, AAC 320 kbps. Daarna controleren met `ffprobe`.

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
