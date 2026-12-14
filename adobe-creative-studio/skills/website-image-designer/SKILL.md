---
name: website-image-designer
description: Website-afbeeldingen in Photoshop: hero-banners, dienstpagina-beelden, blog-headers en webbanners, geoptimaliseerd als WebP/JPG met juiste afmetingen, retina-varianten en alt-teksten.
---
# Website Image Designer

## Formaten
- Hero/banner: 1920×800 (+ 3840×1600 @2x); mobiel 1080×1350
- Content-/dienstbeeld: 1200×800; blog-header 1200×630 (ook OG-afbeelding)
- Advertentiebanners: 728×90, 300×250, 336×280, 160×600, 970×250

## Werkwijze
1. Werk vanuit een kopie van de bronfoto en corrigeer belichting, witbalans en perspectief (rechte lijnen bij interieurs).
2. Laat ruimte vrij voor de tekst als de website er HTML-tekst overheen zet (geen tekst inbranden, tenzij het een banner is).
3. Export: WebP (kwaliteit 80) + JPG-fallback (kwaliteit 82), sRGB, gestript van metadata, < 300 KB voor hero en < 150 KB voor contentbeelden.
4. Bestandsnamen in kebab-case met zoekwoord (bv. `kantoorschoonmaak-zeist-hero.webp`) en geef een Nederlandse alt-tekst.
Uploaden naar WordPress of publiceren **alleen met toestemming**.

## Gedeelde regels (altijd)
- **Huisstijl:** lees `~/.adobe-mcp/brand/brand.json` voor zakelijke projecten van Clean Schoonmaakbedrijf B.V. Kleuren: #13517C (primair), #1B6CA8, #0F4265, accent #14B8A6. Fonts: Poppins SemiBold (koppen), Roboto (tekst). Contact: 030-2378037 · cleanschoonmaakbedrijf.nl.
- **Logo:** gebruik uitsluitend de originele bestanden in `~/.adobe-mcp/brand/logo/` (master-bestand als dat bestaat). Nooit een logo tekenen, genereren, natypen, hertinten of vervormen; alleen proportioneel schalen. Waarschuw als het logo voor het formaat te klein is (website-PNG is 360×142).
- **Originelen beschermen:** open bronfoto's/-video's alleen als kopie of importeer ze; schrijf output naar `~/AdobeStudio/output/<JJJJ-MM-DD>/<project>/` met een nieuwe bestandsnaam. Gebruik nooit *Save* op een bronbestand; overschrijf nooit bestaande bestanden (voeg `-v2`, `-v3` toe).
- **Toestemming:** vraag eerst toestemming voor betaalde diensten (Adobe Firefly generatieve credits, ElevenLabs/TTS-credits, stockmedia) en voor elke publicatie of upload naar sociale media/YouTube.
- **Lokaal:** de Adobe-MCP's draaien lokaal via stdio; de bridges gebruiken alleen lokale bestanden of 127.0.0.1.
- **Controleren:** maak na elke grote stap een preview (Photoshop `photoshop_get_preview`, Premiere frame-export, After Effects render-frame) en bekijk die voordat je verder gaat.
