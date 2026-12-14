---
name: logo-animation
description: Professionele logo-animaties en geanimeerde bedrijfslogo's in After Effects met het originele logobestand: reveals, intro/outro-stings, 2D/3D, met export met en zonder alpha.
---
# Logo Animation

## Harde regel
Animeer **alleen het originele logobestand** (`~/.adobe-mcp/brand/logo/`). Bouw het logo nooit na met tekst- of shape-lagen. Losse onderdelen (huisjes, wisser, woordmerk) mogen alleen gescheiden worden met maskers op het origineel of uit een aangeleverd gelaagd master-bestand (AI/PSD/SVG).

## Werkwijze in After Effects
1. `create-composition`: 1920×1080 (of 3840×2160), 25 fps, 5 s, achtergrond wit of #13517C (gebruik dan het witte logo).
2. De MCP kan niet importeren. Vraag de gebruiker de comp te selecteren en `~/.adobe-mcp/scripts/ae-import-logo.jsx` te draaien (*File → Scripts → Run Script File…*). Dat zet het originele logo als laag `LOGO` in de comp. Zoek de laagindex daarna op met `getLayerInfo`. Schaal het niet boven 100% van de bronpixels; is het te klein, vraag dan om het master-bestand.
3. Animatie "Clean wipe" (standaard): rechthoekmasker op het logo dat van links naar rechts opent (0,3–1,4 s, easeOut), met een witte glans (een shape-laag met gradient, blend mode Add) die erover veegt (1,0–1,8 s), en Scale 92→100% met overshoot-expression.
4. Optioneel 3D: logo als 3D-laag, camera-dolly 5–8%, subtiele schaduw.
5. Houd het eindbeeld 1,5 s stil met tagline/telefoon (Roboto) eronder.
6. Laat de gebruiker renderen: *Composition → Add to Adobe Media Encoder Queue* → preset H.264 Match Source (MP4) en Apple ProRes 4444 met alpha (MOV) → groene ▶-knop.

## Gedeelde regels (altijd)
- **Huisstijl:** lees `~/.adobe-mcp/brand/brand.json` voor zakelijke projecten van Clean Schoonmaakbedrijf B.V. Kleuren: #13517C (primair), #1B6CA8, #0F4265, accent #14B8A6. Fonts: Poppins SemiBold (koppen), Roboto (tekst). Contact: 030-2378037 · cleanschoonmaakbedrijf.nl.
- **Logo:** gebruik uitsluitend de originele bestanden in `~/.adobe-mcp/brand/logo/` (master-bestand als dat bestaat). Nooit een logo tekenen, genereren, natypen, hertinten of vervormen; alleen proportioneel schalen. Waarschuw als het logo voor het formaat te klein is (website-PNG is 360×142).
- **Originelen beschermen:** open bronfoto's/-video's alleen als kopie of importeer ze; schrijf output naar `~/AdobeStudio/output/<JJJJ-MM-DD>/<project>/` met een nieuwe bestandsnaam. Gebruik nooit *Save* op een bronbestand; overschrijf nooit bestaande bestanden (voeg `-v2`, `-v3` toe).
- **Toestemming:** vraag eerst toestemming voor betaalde diensten (Adobe Firefly generatieve credits, ElevenLabs/TTS-credits, stockmedia) en voor elke publicatie of upload naar sociale media/YouTube.
- **Lokaal:** de Adobe-MCP's draaien lokaal via stdio; de bridges gebruiken alleen lokale bestanden of 127.0.0.1.
- **Controleren:** maak na elke grote stap een preview (Photoshop `photoshop_get_preview`, Premiere frame-export, After Effects render-frame) en bekijk die voordat je verder gaat.
