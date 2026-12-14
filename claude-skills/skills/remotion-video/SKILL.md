---
name: remotion-video
description: Programmeerbare React-video's met Remotion - reclamefilms, intro's, outro's, logo-reveals, data-gedreven en template-video's, ondertitels (ook Arabisch/RTL) en composities in 16:9, 9:16 en 1:1 van 15 seconden tot 15 minuten, Full HD en 4K. Gebruik wanneer een video als herbruikbaar React-component/template moet worden gebouwd of met wisselende data (props) in serie moet worden gerenderd. Use for Remotion / React video work.
---

# Remotion Video

Sjabloon `templates/promo/` (Remotion 4.0.549, React 19, TypeScript) bevat:
- `PhotoPromo-16x9`, `PhotoPromo-9x16`, `PhotoPromo-1x1`: foto's met Ken Burns, overgangen (fade/slide), headline-animatie, CTA, muziek met fade, voice-over en ondertitels
- `LogoReveal`: geanimeerd bedrijfslogo (lijnen tekenen zich, vulling, naam)
- de duur volgt uit `durationInSeconds` (5-900 s) via `calculateMetadata`

## Licentie: eerst controleren
Remotion is **niet** MIT. Het is gratis voor individuen en bedrijven met maximaal 3 medewerkers. Grotere bedrijven hebben een
betaalde Company License nodig (https://www.remotion.dev/license). **Vraag de gebruiker** welke situatie geldt
voordat je Remotion voor commercieel werk inzet. Alternatieven zonder deze beperking: `hyperframes-video` en `motion-canvas`.

## Snel starten
```bash
cp -r ~/.claude/skills/remotion-video/templates/promo ./promo && cd promo
npm install
cp ~/pad/naar/fotos/*.jpg public/          # foto's, muziek en voice-over in public/
# props.json aanpassen (images, headline, cta, brandColor, durationInSeconds, music, voiceover, captions)
npx remotion studio                         # live preview in de browser
npm run render            # 16:9 → out/promo-16x9.mp4
npm run render:vertical   # 9:16
npm run render:square     # 1:1
npm run render:4k         # 3840x2160 (--scale=2)
npm run render:logo
```
Ondertitels: `whisperx-subtitles` → `transcribe.py vo.wav --formats json` → `cues` uit de JSON in `props.json` → `captions`.

## Werkwijze
1. Brief vertalen naar props (tekst, kleuren, duur, formaten). Houd teksten kort (≤ 6 woorden per headline).
2. `npm run typecheck`, dan `npx remotion still ... --frame=45` om snel een frame te bekijken.
3. Renderen. Daarna `ffmpeg-studio` voor `mix`/`export`/`qc.py`.
4. Niet publiceren zonder toestemming.

## Foutafhandeling
- Remotion downloadt bij de eerste render Chrome Headless Shell (van remotion.media). Lukt dat niet (offline of geblokkeerd): `npx remotion render ... --browser-executable=/pad/naar/chrome` of zet `REMOTION_BROWSER_EXECUTABLE`.
- "Cannot find module": `npm install` in de projectmap. Houd alle `@remotion/*`-pakketten op exact dezelfde versie.
- Trage render: `--concurrency=50%`, of eerst een lagere `--scale=0.5` om te testen.

Zie `README.md` en `tests/test.sh`.
