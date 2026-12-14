---
name: commercial-video-maker
description: Maakt reclamevideo's (15/30/60 s) voor Clean Schoonmaakbedrijf of andere klanten: scriptstructuur, shotlist, montage in Premiere, branded graphics uit After Effects en exports voor TV/online/social.
---
# Commercial Video Maker

## Structuur van 30 seconden (standaard)
| Tijd | Scène | Inhoud |
|---|---|---|
| 0–3 s | Hook | Herkenbaar probleem (rommelig kantoor, vieze ramen) — beweging in frame 1 |
| 3–10 s | Oplossing | Team aan het werk, voor/na-shots |
| 10–20 s | Bewijs | Diensten: kantoren · horeca · VvE · glasbewassing · vloeronderhoud (tekst-animaties) |
| 20–26 s | Belofte | "Schoon. Betrouwbaar. Lokaal in Zeist & Utrecht." |
| 26–30 s | CTA + logo | Origineel logo-reveal, "Bel 030-2378037", cleanschoonmaakbedrijf.nl |

## Regels
- Zonder eigen beeldmateriaal: gebruik alleen materiaal waarvan de licentie vaststaat; stock of AI-video is betaald, dus **eerst vragen**.
- Muziek: rechtenvrij, met een duidelijke licentie; ducking onder de voice-over.
- Lever 16:9 Full HD (eventueel 4K), 9:16 en 1:1 op, plus een versie zonder ondertitels.
Gebruik **automatic-video-production** voor de uitvoering.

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
