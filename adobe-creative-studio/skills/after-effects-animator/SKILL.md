---
name: after-effects-animator
description: Motion graphics en animatie in Adobe After Effects via de after-effects MCP: bewegende teksten, shape-animaties, 2D/3D-lagen en camera, effecten, expressions, intro's/outro's en reclameanimaties.
---
# After Effects Animator

## Werken met de MCP
- `create-composition` (naam, breedte, hoogte, frameRate, duration, backgroundColor)
- `run-script` met alleen een van de toegestane scripts: `listCompositions`, `getProjectInfo`, `getLayerInfo`, `createComposition`, `createTextLayer`, `createShapeLayer`, `createSolidLayer`, `setLayerProperties`, `setLayerKeyframe`, `setLayerExpression`, `applyEffect`, `applyEffectTemplate`, `createCamera`, `batchSetLayerProperties`, `setCompositionProperties`, `duplicateLayer`, `deleteLayer`, `setLayerMask`. Daarna **altijd** `get-results`.
- Willekeurige ExtendScript en het importeren van bestanden **kan niet** via deze MCP. Voor beeldmateriaal/logo: laat de gebruiker `~/.adobe-mcp/scripts/ae-import-logo.jsx` draaien (*File → Scripts → Run Script File…*) of het bestand importeren met *File → Import → File…* (Ctrl/Cmd+I).
- Effecttemplates: `gaussian-blur`, `directional-blur`, `color-balance`, `brightness-contrast`, `curves`, `glow`, `drop-shadow`, `cinematic-look`, `text-pop`.
- Renderen gaat niet via de MCP: de gebruiker klikt *Composition → Add to Render Queue* (of *Add to Adobe Media Encoder Queue*) en daarna **Render**.
- `setLayerKeyframe` / `setLayerExpression` voor animatie
- `apply-effect` / `apply-effect-template` (bv. glow, blur, drop shadow) — zie `mcp_aftereffects_get_effects_help`
Het bridge-paneel moet open zijn (*Window → mcp-bridge-auto.jsx*, met "Auto-run commands" aangevinkt).

## Animatieprincipes
- Easing: gebruik nooit lineaire beweging voor UI/logo; gebruik een expression-overshoot of easeOut. Voorbeeld van een expression op Scale: `freq=3;decay=6;n=0;if(numKeys>0){n=nearestKey(time).index;if(key(n).time>time)n--;}if(n>0){t=time-key(n).time;amp=velocityAtTime(key(n).time-thisComp.frameDuration/10);value+amp*Math.sin(freq*t*2*Math.PI)/Math.exp(decay*t);}else value`
- Timing: intro 3–5 s, logo-reveal 2–4 s, lower third 4–6 s; houd 1 s rust aan het eind.
- 3D: zet lagen op 3D (`setLayerProperties` threeDLayer) + `createCamera` voor diepte; houd beweging subtiel.

## Export
Render via de Render Queue/Media Encoder met H.264 (MP4), of ProRes 4444 met alpha voor overlays in Premiere. Schrijf naar de output-map.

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
