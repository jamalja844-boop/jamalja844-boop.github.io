# Claude Code Studio-skills: video en websites

29 eigen [Agent Skills](https://docs.claude.com/en/docs/claude-code/skills) voor Claude Code, aangevuld met officiële skills
(Unslop Anything, HyperFrames, Remotion). Samen vormen ze een **Video Studio** (foto's en eigen clips naar reclamefilm, montage,
motion graphics, 3D, ondertitels, social-versies, livestream-loops) en een **Website Studio** (ontwerp, componenten, scrollanimatie,
3D, bouw, UI-review en audit). De `creative-director` en de workflow-skills kiezen automatisch de juiste tools.

Elke skill heeft een eigen map met `SKILL.md` (YAML-frontmatter), `README.md`, scripts, sjablonen en `tests/test.sh`.

## Installeren

```bash
git clone <deze repo> && cd claude-skills
bash doctor.sh                 # controleert OS, Node, Python, FFmpeg (+libass), GPU, fonts, Chromium
./install.sh                   # macOS / Linux / WSL: skills → ~/.claude/skills, tools → ~/.claude/studio
./install.sh --system-deps     # optioneel: ook ffmpeg, espeak-ng, hunspell, fonts, pango/cairo (vraagt eerst)
./install.sh --official       # optioneel: officiële skills op gecontroleerde, vastgepinde versies (review + bevestiging per groep)
bash run-tests.sh --installed  # alle skills testen → TEST-REPORT.md
python3 ~/.claude/skills/skill-manager/scripts/manage.py list   # overzicht, updates, reparatie, back-ups
```
Windows: `powershell -ExecutionPolicy Bypass -File .\install.ps1` (tests via Git Bash of WSL).
Projectgebonden in plaats van persoonlijk: `./install.sh --dest ./.claude/skills`.

**Veiligheid**
- Bestaande skills worden nooit zonder back-up en toestemming vervangen. Back-ups staan in `~/.claude/skills-backup/<tijd>/`.
- Systeempakketten worden alleen met `--system-deps` geïnstalleerd, en ook dan pas na bevestiging.
- Python-pakketten komen in een eigen venv, Node-pakketten in `~/.claude/studio`. Er gebeurt niets globaal.
- Er worden geen API-sleutels opgeslagen. Gebruik omgevingsvariabelen of een geheimenbeheerder (zie `.env.example`).
- Er wordt **nooit automatisch gepubliceerd**: geen uploads, geen deploys en geen posts zonder jouw expliciete toestemming.

## Workflow-commando's (beginnen hier)

| Commando | Wat |
|---|---|
| `/video-studio` | Startpunt voor elke video: foto's + eigen clips + logo + voice/muziek → MP4 per platform, 1–15 min, Full HD/4K |
| `/video-editor` | Bestaande opnames: stiltes eruit, knippen, samenvoegen, logo, titels, mixen, exporteren |
| `/motion-designer` | Motion graphics: kiest GSAP, Anime.js, mo.js, Rough.js, Motion Canvas, Manim of HyperFrames |
| `/3d-animation` | 3D-logo's, productrotaties, transparante 3D-overlays, 3D op websites |
| `/subtitle-generator` | Transcriberen → QC → inbranden of los/zacht spoor (nl, en, ar, pl, tr) |
| `/social-video` | Versies voor YouTube, Shorts, TikTok, Reels, Instagram, Facebook, LinkedIn + veilige zones |
| `/commercial-video` | Bedrijfsreclame: briefing, script, storyboard, licenties, productie, oplevering |
| `/website-builder` | Website van briefing tot geteste preview (designer → componenten → developer → animator → review) |
| `/app-designer` | Mobiele apps en PWA's: platformconventies, tokens, review met Unslop (mobile) |
| `/ui-review` | Screenshots mobiel/tablet/desktop + Unslop Anything + WCAG/SEO/prestaties → REVIEW.md |
| `/skill-manager` | Skills tonen, updates controleren, afhankelijkheden, testen, repareren, back-ups herstellen |
| `/system-check` | Controle van OS, GPU, Claude Code, Node, Python, Git, FFmpeg, Playwright, render-libs, skills |
| `/component-library` | shadcn/ui, Radix, Tailwind, Lucide, Motion, Magic UI, Aceternity — met licentiecontrole |

## Officiële skills (via `install.sh --official` of skill-manager)

| Groep | Skills | Bron (vastgepind) | Licentie |
|---|---|---|---|
| Unslop Anything | `unslop-anything` | github.com/erkamyaman/unslop-anything @ e56ffb1 (4.0.0) | MIT |
| HyperFrames | `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use` | github.com/heygen-com/hyperframes @ v0.10.42 | Apache-2.0 |
| Remotion | 14 × `remotion-*` (best-practices, render, captions, studio, license, …) | github.com/remotion-dev/skills @ 95b307d (4.0.549) | Remotion License |

Geen dubbele skills: `remotion-video` en `hyperframes-video` bevatten alleen de studio-sjablonen en de lokale renderer en
verwijzen voor de rest naar de officiële skills. De optionele Unslop-hook (wijzigt `~/.claude/settings.json`) wordt niet geïnstalleerd.
HyperFrames-telemetrie staat uit met `HYPERFRAMES_NO_TELEMETRY=1` en `DO_NOT_TRACK=1`.

## Gereedschap-skills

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
- `examples/website-demo/`: een volledige site, gebouwd met `new-site.sh`, geaudit en door Unslop Anything gecontroleerd.
- `skills/component-library/templates/react-ui/`: React + Radix + Tailwind + Lucide + Motion, licenties gecontroleerd.

## Structuur

```
claude-skills/
├── install.sh · install.ps1 · doctor.sh · run-tests.sh · .env.example · SKILLS-INSTALLATION-REPORT.md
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
| React 19, Radix UI, Motion, clsx, tailwind-merge | MIT | |
| lucide-react | ISC | |
| class-variance-authority | Apache-2.0 | |
| Unslop Anything 4.0.0 | MIT | officiële skill |
| FFmpeg | LGPL/GPL (afhankelijk van de build) | |

Muziek en voice-overs: gebruik eigen opnames of aantoonbaar rechtenvrije bronnen. QC controleert de techniek, niet de rechten.
