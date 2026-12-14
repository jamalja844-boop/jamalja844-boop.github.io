# Claude Code Studio-skills: video en websites

Zestien modulaire [Agent Skills](https://docs.claude.com/en/docs/claude-code/skills) voor Claude Code. Samen vormen ze een
**Video Studio** (foto's naar reclamefilm, motion graphics, 3D, ondertitels, livestream-loops) en een **Website Studio**
(ontwerp, scrollanimatie, 3D, bouw en audit). De `creative-director` stuurt alles aan.

Elke skill heeft een eigen map met `SKILL.md` (YAML-frontmatter), `README.md`, scripts, sjablonen en `tests/test.sh`.

## Installeren

```bash
git clone <deze repo> && cd claude-skills
bash doctor.sh                 # controleert OS, Node, Python, FFmpeg (+libass), GPU, fonts, Chromium
./install.sh                   # macOS / Linux / WSL: skills → ~/.claude/skills, tools → ~/.claude/studio
./install.sh --system-deps     # optioneel: ook ffmpeg, espeak-ng, hunspell, fonts, pango/cairo (vraagt eerst)
bash run-tests.sh --installed  # alle skills testen → TEST-REPORT.md
```
Windows: `powershell -ExecutionPolicy Bypass -File .\install.ps1` (tests via Git Bash of WSL).
Projectgebonden in plaats van persoonlijk: `./install.sh --dest ./.claude/skills`.

**Veiligheid**
- Bestaande skills worden nooit zonder back-up en toestemming vervangen. Back-ups staan in `~/.claude/skills-backup/<tijd>/`.
- Systeempakketten worden alleen met `--system-deps` geïnstalleerd, en ook dan pas na bevestiging.
- Python-pakketten komen in een eigen venv, Node-pakketten in `~/.claude/studio`. Er gebeurt niets globaal.
- Er worden geen API-sleutels opgeslagen. Gebruik omgevingsvariabelen of een geheimenbeheerder (zie `.env.example`).
- Er wordt **nooit automatisch gepubliceerd**: geen uploads, geen deploys en geen posts zonder jouw expliciete toestemming.

## Slash-commando's

| Commando | Wat |
|---|---|
| `/creative-director` | Orchestrator: analyseert de opdracht, kiest skills, voert een productiebrief uit en doet QC |
| `/ffmpeg-studio` | Foto → video, reclamefilm, audio (ducking, -14 LUFS), 16:9/9:16/1:1, Full HD/4K, loops, QC |
| `/remotion-video` | React-video's (templates, props, intro/outro, logo, ondertitels incl. RTL) |
| `/hyperframes-video` | HTML/CSS/JS → MP4 of transparante MOV/WebM (HeyGen HyperFrames + lokale renderer) |
| `/motion-canvas` | Uitlegvideo's en motion graphics in TypeScript |
| `/threejs-3d` | 3D-logo's, producten, belichting en camera; video of web |
| `/manim-animation` | Infographics, grafieken en diagrammen (Python) |
| `/roughjs-animation` | Handgetekende whiteboard-animaties |
| `/gsap-motion` | Timelines, SplitText, ScrollTrigger, parallax |
| `/animejs-motion` | Logo-reveals, tekst per letter, UI-animaties |
| `/mojs-effects` | Bursts, confetti en motion-accenten (ook als overlay) |
| `/whisperx-subtitles` | Transcriptie en ondertitels: NL, EN, AR, PL, TR (SRT/VTT/ASS/JSON) |
| `/auto-editor` | Stiltes veilig knippen of inkorten, export naar NLE |
| `/website-designer` | Visuele richting, design tokens, typeschaal, WCAG-contrast |
| `/website-animator` | Scroll-verhalen, gepinde galerijen, 3D-productviewer, motion-check |
| `/website-developer` | Vite/TS/Tailwind/GSAP/Three.js-sites met SEO, CSP, formulieren en audit |

Je hoeft geen commando te typen: Claude laadt een skill automatisch als je opdracht bij de beschrijving past.

## Foto-animatie versus generatieve AI-video

| | Lokale foto-animatie (deze skills) | Generatieve AI-video |
|---|---|---|
| Wat beweegt | De **camera**: zoom, pan, Ken Burns, parallax, overgangen | Mensen of objecten **bewegen echt** (lopen, praten, draaien) |
| Hoe | FFmpeg, Remotion, Three.js: deterministisch en lokaal | Een AI-model via een API |
| Kosten/privacy | Gratis; beelden blijven op je computer | Betaald; beelden gaan naar de aanbieder |
| In deze studio | Volledig ingebouwd | **Niet automatisch.** Alleen via een model of API die jij goedkeurt, met jouw sleutel in een env-variabele. Claude vraagt eerst toestemming en noemt de kosten. |

## Voorbeelden

- `examples/video-demo/`: brief → reclamefilm (15 s) in 16:9, 9:16 en 1:1 met voice-over, muziek, ondertitels en QC.
- `examples/website-demo/`: een volledige site, gebouwd met `new-site.sh` en geaudit.

## Structuur

```
claude-skills/
├── install.sh · install.ps1 · doctor.sh · run-tests.sh · .env.example
├── skills/<naam>/{SKILL.md, README.md, scripts/, templates/, tests/test.sh}
└── examples/{video-demo, website-demo}
```

## Licenties

De scripts in deze repo zijn eigen werk. Gebruikte pakketten (versies vastgepind):

| Pakket | Licentie | Let op |
|---|---|---|
| Remotion 4.0.549 | eigen licentie | gratis voor particulieren en bedrijven met ≤ 3 medewerkers; daarboven een betaalde company license |
| GSAP 3.15.1 | Standard No-Charge | gratis, ook commercieel; alle plugins inbegrepen |
| hyperframes 0.10.42 | Apache-2.0 | |
| Motion Canvas 3.17.2, three 0.187.0, animejs 5.0.1, @mojs/core 1.7.1, roughjs 4.6.6, Vite, Tailwind | MIT | |
| Manim 0.22.1, faster-whisper 1.2.1 | MIT | |
| auto-editor 31.12.0 | Unlicense | |
| axe-core 4.14.1 | MPL-2.0 | |
| FFmpeg | LGPL/GPL (afhankelijk van de build) | |

Muziek en voice-overs: gebruik eigen opnames of aantoonbaar rechtenvrije bronnen. QC controleert de techniek, niet de rechten.
