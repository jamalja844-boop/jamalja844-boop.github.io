---
name: photoshop-designer
description: Professioneel ontwerp en fotobewerking in Adobe Photoshop via de photoshop MCP: reclameposters, achtergrond verwijderen, retouche, beeldverbetering, compositie en export naar PSD/PNG/JPG/WebP.
---
# Photoshop Designer

## Workflow
1. `photoshop_ping` → `photoshop_get_version` (WebP/AVIF-export vereist PS 23.2+; Generative Fill PS 24+).
2. Nieuw document met `photoshop_create_document` (bv. A3 poster 3508×4961 px @300 ppi, RGB voor digitaal / CMYK alleen op verzoek van de drukker).
3. Bouw in lagen en groepen met heldere namen: `Achtergrond`, `Foto`, `Kop`, `Subkop`, `CTA`, `Logo`, `Contact`.
4. Gebruik recepten waar mogelijk (één undo-stap): `remove_background` (bewerkbaar met masker), `enhance_portrait`, `prepare_for_web`, `smart_sharpen`, en kleur-/tooncorrectie.
5. Bekijk een preview; controleer contrast, uitlijning (marges ≥ 5% van de breedte) en spelling.
6. Sla de PSD op als **nieuw** bestand en exporteer met `photoshop_export_as`: PNG (transparantie), JPG (kwaliteit 85–92, sRGB), WebP (web).

## Achtergrond verwijderen
Dupliceer eerst de laag of het document; gebruik het recept `remove_background` zodat een masker overblijft (niet-destructief). Exporteer als PNG/WebP met transparantie.

## Generatieve AI
`photoshop_generative_*` kost Adobe Firefly-credits → **eerst toestemming vragen**.

## Reclameposter (sjabloon)
Hiërarchie: 1 beeld → 2 kop (Poppins SemiBold, max. 6 woorden) → 3 voordeel/aanbod → 4 CTA-balk in #13517C met wit "Bel 030-2378037" → 5 logo rechtsonder of bovenaan met vrije ruimte → 6 website.

## Gedeelde regels (altijd)
- **Huisstijl:** lees `~/.adobe-mcp/brand/brand.json` voor zakelijke projecten van Clean Schoonmaakbedrijf B.V. Kleuren: #13517C (primair), #1B6CA8, #0F4265, accent #14B8A6. Fonts: Poppins SemiBold (koppen), Roboto (tekst). Contact: 030-2378037 · cleanschoonmaakbedrijf.nl.
- **Logo:** gebruik uitsluitend de originele bestanden in `~/.adobe-mcp/brand/logo/` (master-bestand als dat bestaat). Nooit een logo tekenen, genereren, natypen, hertinten of vervormen; alleen proportioneel schalen. Waarschuw als het logo voor het formaat te klein is (website-PNG is 360×142).
- **Originelen beschermen:** open bronfoto's/-video's alleen als kopie of importeer ze; schrijf output naar `~/AdobeStudio/output/<JJJJ-MM-DD>/<project>/` met een nieuwe bestandsnaam. Gebruik nooit *Save* op een bronbestand; overschrijf nooit bestaande bestanden (voeg `-v2`, `-v3` toe).
- **Toestemming:** vraag eerst toestemming voor betaalde diensten (Adobe Firefly generatieve credits, ElevenLabs/TTS-credits, stockmedia) en voor elke publicatie of upload naar sociale media/YouTube.
- **Lokaal:** de Adobe-MCP's draaien lokaal via stdio; de bridges gebruiken alleen lokale bestanden of 127.0.0.1.
- **Controleren:** maak na elke grote stap een preview (Photoshop `photoshop_get_preview`, Premiere frame-export, After Effects render-frame) en bekijk die voordat je verder gaat.
