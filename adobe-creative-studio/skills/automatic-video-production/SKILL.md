---
name: automatic-video-production
description: End-to-end automatische videoproductie: van brief of ruw materiaal naar een geëxporteerde video met script, montage in Premiere, animaties uit After Effects, ondertitels, muziek en exports per platform.
---
# Automatic Video Production

## Pijplijn
1. **Brief → script:** doel, doelgroep, platform, lengte, kernboodschap en CTA. Schrijf een script per scène met tijdcodes.
2. **Assets inventariseren:** clips, foto's, logo (origineel), muziek (licentie controleren). Maak proxies met ffmpeg als de bron 4K/H.265 is.
3. **Graphics:** titel, lower thirds en het eind-logo in After Effects (skill **after-effects-animator** / **logo-animation**) → ProRes 4444 met alpha.
4. **Montage:** in Premiere (skill **premiere-video-editor**) volgens het script, met graphics op V2/V3.
5. **Spraak & ondertitels:** voice-over (eigen opname, of TTS na toestemming) → WhisperX → SRT → captions.
6. **Afwerking:** kleur, audiomix tot −14 LUFS, ondertitels gecontroleerd.
7. **Exports per platform:** 16:9 (YouTube), 9:16 (TikTok/Reels/Shorts), 1:1 of 4:5 (feed). Gebruik safe zones.
8. **QA:** controleer met ffprobe (duur, resolutie, fps, audio), bekijk een contactsheet van frames en controleer de spelling. Lever een kort rapport aan.
Publiceer nooit zonder expliciete toestemming.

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
