---
name: social-media-designer
description: Social-media-ontwerpen in Photoshop (en korte clips via Premiere/After Effects): Instagram-, Facebook-, LinkedIn- en TikTok-posts, stories, carrousels en reels-covers in huisstijl en op de juiste formaten.
---
# Social Media Designer

## Formaten (px)
| Kanaal | Formaat |
|---|---|
| Instagram/Facebook feed | 1080×1350 (4:5) of 1080×1080 |
| Stories / Reels / TikTok | 1080×1920 (safe zone: 250 px boven/onder vrij) |
| LinkedIn post | 1200×1200 of 1200×627 |
| X/Twitter | 1600×900 |
| YouTube-thumbnail | 1280×720 |

## Werkwijze
1. Eén master-PSD per campagne met artboards per formaat (`photoshop_export_artboards`).
2. Kop maximaal 6 woorden, contrast WCAG AA, logo klein maar leesbaar, CTA.
3. Export PNG/JPG (sRGB) en WebP. Gebruik het recept `prepare_for_web` voor verscherping.
4. Geef een caption-voorstel (NL) met maximaal 5 relevante hashtags (#schoonmaakbedrijf #zeist #utrecht …).
Plaats of plan nooit posts zonder toestemming.

## Gedeelde regels (altijd)
- **Huisstijl:** lees `~/.adobe-mcp/brand/brand.json` voor zakelijke projecten van Clean Schoonmaakbedrijf B.V. Kleuren: #13517C (primair), #1B6CA8, #0F4265, accent #14B8A6. Fonts: Poppins SemiBold (koppen), Roboto (tekst). Contact: 030-2378037 · cleanschoonmaakbedrijf.nl.
- **Logo:** gebruik uitsluitend de originele bestanden in `~/.adobe-mcp/brand/logo/` (master-bestand als dat bestaat). Nooit een logo tekenen, genereren, natypen, hertinten of vervormen; alleen proportioneel schalen. Waarschuw als het logo voor het formaat te klein is (website-PNG is 360×142).
- **Originelen beschermen:** open bronfoto's/-video's alleen als kopie of importeer ze; schrijf output naar `~/AdobeStudio/output/<JJJJ-MM-DD>/<project>/` met een nieuwe bestandsnaam. Gebruik nooit *Save* op een bronbestand; overschrijf nooit bestaande bestanden (voeg `-v2`, `-v3` toe).
- **Toestemming:** vraag eerst toestemming voor betaalde diensten (Adobe Firefly generatieve credits, ElevenLabs/TTS-credits, stockmedia) en voor elke publicatie of upload naar sociale media/YouTube.
- **Lokaal:** de Adobe-MCP's draaien lokaal via stdio; de bridges gebruiken alleen lokale bestanden of 127.0.0.1.
- **Controleren:** maak na elke grote stap een preview (Photoshop `photoshop_get_preview`, Premiere frame-export, After Effects render-frame) en bekijk die voordat je verder gaat.
