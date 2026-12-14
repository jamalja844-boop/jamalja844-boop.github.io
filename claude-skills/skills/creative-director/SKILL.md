---
name: creative-director
description: Centrale regie voor video- en websiteproducties - analyseert een opdracht (reclamefilm, foto's naar video, logoanimatie, uitlegvideo, ondertitels, livestream-loop, website), stelt een productiebrief op, kiest de juiste skills (remotion-video, hyperframes-video, motion-canvas, threejs-3d, manim-animation, roughjs-animation, gsap-motion, animejs-motion, mojs-effects, whisperx-subtitles, auto-editor, ffmpeg-studio, website-designer, website-animator, website-developer), coördineert de productie, voert QC uit en rapporteert. Gebruik bij elke bredere creatieve opdracht of als niet duidelijk is welke skill nodig is. Use as the orchestrator for creative video/web productions.
---

# Creative Director

## 1. Opdracht analyseren
Stel vast (en vraag alleen wat echt ontbreekt):
- **Doel en kanaal**: YouTube (16:9), Reels/TikTok/Shorts (9:16), feed (1:1), website, livestream (OBS/YouTube Live).
- **Duur** (15 s tot 15 min), **resolutie** (Full HD/4K), **talen** (nl, en, ar, pl, tr), en ondertitels ingebrand of los.
- **Materiaal**: foto's, logo (SVG), video, voice-over, muziek **met licentie**, huisstijl.
- **Type beweging**: zie de tabel hieronder.

## 2. Lokale fotoanimatie of generatieve AI-video
| | Lokale fotoanimatie | Generatieve AI-video |
|---|---|---|
| Wat beweegt | de **camera** (zoom, pan, parallax, overgangen) | **personen/objecten in het beeld** (lopen, praten, golven) |
| Skills | ffmpeg-studio, remotion-video, hyperframes-video | geen lokale skill: alleen via een goedgekeurd model/API |
| Kosten/risico | gratis, lokaal, voorspelbaar | betaald (credits), externe dienst, rechten/likeness |
| Regel | standaardkeuze | **alleen na expliciete toestemming** van de gebruiker, met een dienst die de gebruiker kiest of al gekoppeld heeft. Noem kosten, upload van materiaal en voorwaarden vóóraf. Nooit herkenbare echte personen genereren zonder hun toestemming. |

## 3. Skill-routering
| Opdracht | Primair | Aanvullend |
|---|---|---|
| Foto's naar reclamefilm (snel) | ffmpeg-studio (`slideshow`) | whisperx-subtitles, creative-director/produce.py |
| Herbruikbare template / serie met data | remotion-video | ffmpeg-studio QC |
| Typografie-/promo-video in HTML | hyperframes-video | gsap-motion |
| Uitlegvideo / presentatie | motion-canvas | manim-animation (grafieken), roughjs-animation (schets) |
| Infographic / diagram / data | manim-animation | motion-canvas |
| Logoanimatie 2D | animejs-motion of remotion-video (LogoReveal) | mojs-effects (accent) |
| Logoanimatie 3D | threejs-3d | hyperframes-video renderer (`--alpha` voor overlay) |
| Effecten/deeltjes/overlay | mojs-effects | ffmpeg overlay |
| Talking head / podcast opschonen | auto-editor | whisperx-subtitles, ffmpeg-studio `voiceclean`/`mix` |
| Ondertitels (meertalig) | whisperx-subtitles | srt_tools (vertalen), ffmpeg-studio `burnsubs` |
| Livestream-loop | ffmpeg-studio `loop --hours` + `export --preset live-loop` | |
| Website | website-builder (designer → component-library → developer → animator → ui-review) | threejs-3d, gsap-motion |
| App-ontwerp (mobiel/PWA) | app-designer | unslop-anything, ui-review |
| Ontwerp-/UI-review, "minder AI-achtig" | ui-review | officiële unslop-anything (`review`, `treat`, `style`) |
| Social-versies + veilige zones | social-video | ffmpeg-studio `export --platform` |
| Bedrijfsreclame met script/storyboard | commercial-video | video-studio, motion-designer |
| Bestaande opname monteren | video-editor | auto-editor, subtitle-generator |
| Remotion-specifiek (Studio, render, captions, licentie) | officiële `remotion-best-practices` en `remotion-*` | remotion-video (sjabloon) |
| HyperFrames-compositie, registry-blokken, HeyGen-media | officiële `hyperframes`, `hyperframes-registry`, `media-use` (betaalde media alleen met toestemming) | hyperframes-video (lokale renderer) |
| Omgeving/skills controleren of bijwerken | system-check, skill-manager | |

Ingangen voor de gebruiker: `/video-studio`, `/video-editor`, `/motion-designer`, `/3d-animation`, `/subtitle-generator`, `/social-video`,
`/commercial-video`, `/website-builder`, `/app-designer`, `/ui-review`, `/skill-manager`, `/system-check`. Deze workflow-skills volgen dezelfde regels als hieronder.

## 4. Produceren
- Schrijf een brief: `templates/brief.example.json` (video). Voor websites: `website-designer/templates/design-brief.md`.
- Toon eerst het plan: `python3 scripts/produce.py brief.json --dry-run`. Voer het daarna uit met de venv-python (`~/.claude/studio/.venv/bin/python`).
- `produce.py` ondersteunt: `photo-promo`, `html`, `live-loop`, `remotion`. Andere combinaties stuur je zelf stap voor stap aan met de skills.

## 5. Kwaliteitscontrole (altijd)
- Video: `ffmpeg-studio/scripts/qc.py` (resolutie, fps, duur, loudness -14 LUFS, true peak, stilte, zwart/bevroren beeld, ondertitels: overlap, leessnelheid, regellengte, spelling).
- Website: `website-developer/scripts/audit.mjs` en `website-animator/scripts/check-motion.mjs`.
- Bekijk zelf minstens 3 frames (begin/midden/eind) per formaat. Los FAIL-meldingen op en test opnieuw.

## 6. Opleveren
- Een overzicht met bestanden, formaten, duur, QC-resultaat, gebruikte muziek/fonts met licentie, en open punten.
- **Nooit publiceren, uploaden, posten of streamen** zonder expliciete toestemming per actie.
- API-sleutels alleen via omgevingsvariabelen of de secret-store; nooit in briefs, code of rapporten.

Zie `README.md`, `templates/` en `tests/test.sh`.

## Installatievereisten
- alle studio-skills; controle met skill `system-check`
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/creative-director/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Lokaal werken; betaalde/generatieve diensten, uploads en publiceren alleen na expliciete toestemming. `manifest.json` noteert `published: false`.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- Routering bijwerken als er skills bijkomen; `skill-manager list` toont wat geïnstalleerd is.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- officiële skills `hyperframes`, `remotion-best-practices`, `unslop-anything`
