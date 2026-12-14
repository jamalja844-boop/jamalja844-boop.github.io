---
name: remotion-video
description: Kant-en-klare Remotion-sjablonen van deze studio - fotoreclamefilm in 16:9, 9:16 en 1:1 (Ken Burns, overgangen, CTA, voice-over, muziek met ducking, ondertitels incl. Arabisch/RTL) en een logo-reveal, duur 5-900 s, Full HD/4K. Gebruik wanneer een studio-sjabloon met props snel gevuld en gerenderd moet worden. Voor algemene Remotion-kennis (nieuw project, best practices, render-opties, captions, licentie) gelden de officiële remotion-* skills. Use for the ready-made Remotion promo/logo templates.
---

> **Afbakening:** de officiële Remotion-skills (`remotion-best-practices`, `remotion-create`, `remotion-render`, `remotion-captions`, `remotion-license` …) zijn leidend voor Remotion-kennis. Deze skill levert alleen de geteste studio-sjablonen en de koppeling met `creative-director`/QC.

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

## Installatievereisten
- Node.js ≥ 20 + npm
- FFmpeg met libass
- Chromium (Remotion downloadt Chrome Headless Shell of gebruikt `--browser-executable`)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/remotion-video/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Remotion heeft een **eigen licentie**: bedrijven met meer dan 3 medewerkers hebben een company license nodig — meld dit aan de gebruiker vóór commercieel gebruik (skill `remotion-license`). Renderen gebeurt lokaal; Remotion Lambda/Cloud Run (betaald, upload naar AWS/GCP) alleen na toestemming.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- npm-pakketten `remotion` en `@remotion/*` altijd op exact dezelfde versie houden (`npx remotion upgrade`, of officiële skill `remotion-upgrade`).
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- remotion.dev/docs
- remotion.dev/license
- officiële skills `remotion-best-practices` e.a. (github.com/remotion-dev/skills)
