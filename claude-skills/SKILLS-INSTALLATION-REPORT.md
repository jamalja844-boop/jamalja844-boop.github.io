# Installatierapport Claude Code-skills

- Datum: 14 december 2026
- Omgeving: Ubuntu 24.04 (x86_64), 4 CPU-kernen, 15 GB RAM, **geen GPU**. Dit is een cloudcontainer, niet je eigen computer.
  Op je eigen computer installeer je alles met `./install.sh --official` (macOS/Linux/WSL) of `install.ps1 -Official` (Windows).
- Skills-map: `~/.claude/skills` (persoonlijk). Gedeelde tools staan in `~/.claude/studio`.
- Regel voor dit rapport: een onderdeel heet alleen **geslaagd** als zowel de installatie als de bijbehorende test echt geslaagd zijn.

## 1. Samenvatting

| Onderdeel | Status |
|---|---|
| Systeemcontrole | ✔ geslaagd. Alles wat vereist is, is aanwezig. Waarschuwing: er is geen GPU. |
| Officiële skills: Unslop Anything (1), HyperFrames (4), Remotion (14) | ✔ geïnstalleerd en herkend door Claude Code |
| 29 eigen skills (16 studio, 12 workflow, component-library) | ✔ geïnstalleerd en herkend; zelftests: zie §5 |
| 10 praktijktests | ✔ alle 10 geslaagd (§6) |
| Back-ups | ✔ 16 bestaande skills vóór vervanging geback-upt in `~/.claude/skills-backup/20261214-071637/` |
| Niet gewijzigd | `~/.claude/settings.json` (bestaat niet en is niet aangemaakt), hooks, en de bestaande skills `session-start-hook` en `synced` |

## 2. Systeemcontrole (software en versies)

| Software | Versie | Bron |
|---|---|---|
| Claude Code | 2.1.346 | aanwezig |
| Node.js / npm | 22.23.5 / 10.9.9 | aanwezig |
| Python / pip / venv | 3.13.18 / 24.0 / ja | aanwezig |
| Git | 2.43.0 | aanwezig |
| FFmpeg / FFprobe | 6.1.1 (libass, xfade, zoompan, loudnorm, sidechaincompress, libx264, ProRes) | Ubuntu-pakket |
| Playwright + Chromium | 1.63.0 (headless shell in `/opt/pw-browsers`) | npm (officieel) |
| axe-core | 4.14.1 | npm |
| faster-whisper / CTranslate2 | 1.2.1 / 4.9.3 | PyPI, in `~/.claude/studio/.venv` |
| Manim Community | 0.22.1 (cairo/pango aanwezig) | PyPI, venv |
| auto-editor | 31.12.0 | PyPI, venv |
| espeak-ng, hunspell (nl, en, ar), Noto Sans, Noto Naskh Arabic | aanwezig | Ubuntu-pakketten |
| GPU | **geen** | Whisper draait op CPU (model `small`), 3D via software-rendering |
| LaTeX | niet aanwezig (optioneel) | Manim-sjablonen gebruiken `Text` |

Per project vastgepind (in `package.json` van de sjablonen; ze worden per project met `npm install` geïnstalleerd, niet globaal):

| Pakket | Versie |
|---|---|
| Remotion | 4.0.549 |
| HyperFrames CLI | 0.10.42 (via `npx hyperframes@0.10.42`) |
| Motion Canvas | 3.17.2 (met Vite 5.4.21) |
| three | 0.187.0 |
| GSAP | 3.15.1 |
| Anime.js | 5.0.1 |
| @mojs/core | 1.7.1 |
| roughjs | 4.6.6 |
| React | 19.3.1 |
| Radix | Dialog 1.3.4 / Slot 1.5.3 |
| lucide-react | 1.91.0 |
| motion | 15.0.2 |
| Tailwind | 4.3.5 |
| Vite | 8.4.2 |
| TypeScript | 5.9.3 |

Opnieuw controleren: `bash ~/.claude/skills/system-check/scripts/check.sh`.

## 3. Officiële skills

Werkwijze per bron:
1. Repository gekloond van GitHub.
2. Installatiescripts en skillscripts gelezen en gecontroleerd op netwerkaanroepen, child processes, `settings.json` en sleutels.
3. Licentie gecontroleerd.
4. Geïnstalleerd met de eigen installer van het project, vanuit de gecontroleerde checkout.
5. Vastgepind in `skills/skill-manager/manifest.json`.

| Groep | Skills | Versie / ref | Licentie | Bevindingen review |
|---|---|---|---|---|
| **Unslop Anything** (github.com/erkamyaman/unslop-anything) | `unslop-anything` | 4.0.0 @ e56ffb1 | MIT | Scripts doen geen netwerkverzoeken. De **optionele hook** (past `~/.claude/settings.json` aan) is **niet** geïnstalleerd. Eigen testsuite: 838/839 geslaagd. De ene fout is een timingtest (< 2 s verwacht, 3,7 s gemeten op deze trage VM) en hangt aan de omgeving. |
| **HyperFrames** (github.com/heygen-com/hyperframes) | `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use` | v0.10.42 | Apache-2.0 | Netwerk alleen met jouw sleutels (HeyGen, Gemini) en via telemetrie (PostHog). Telemetrie staat uit met `HYPERFRAMES_NO_TELEMETRY=1` en `DO_NOT_TRACK=1`. De skill vraagt om een "usage note" te mogen sturen; zeg nee als je dat niet wilt. `hyperframes skills check`: 4 actueel. |
| **Remotion** (github.com/remotion-dev/skills) | 14 × `remotion-*` | 4.0.549 @ 95b307d | Remotion License | Commercieel gebruik door bedrijven met meer dan 3 medewerkers vereist een company license (skill `remotion-license`). |

Overige HyperFrames-skills:
- Niet geïnstalleerd (bewust, niet nodig): `reverse-any-video`, `style-sampling`.
- Op aanvraag: `figma`, `remotion-to-hyperframes`, `slideshow`.

**Geen dubbele skills.** `remotion-video` en `hyperframes-video` hebben een smallere beschrijving gekregen. Ze bevatten alleen de studiosjablonen en de lokale renderer, en verwijzen voor de rest naar de officiële skills.

**Update beschikbaar, niet geïnstalleerd.** HyperFrames v0.10.43 is uit. Volgens je regels werk ik pas bij na je toestemming:
```bash
python3 ~/.claude/skills/skill-manager/scripts/manage.py update hyperframes        # toont eerst wijzigingen en review
python3 ~/.claude/skills/skill-manager/scripts/manage.py update hyperframes --confirm
```

## 4. Eigen skills (locatie `~/.claude/skills/<naam>`, bron `claude-skills/skills/<naam>`)

**Workflow** (beginnen hier):

| Skill | Doel |
|---|---|
| `/video-studio` | Elke video maken |
| `/video-editor` | Bestaande opnames monteren |
| `/motion-designer` | Motion graphics |
| `/3d-animation` | 3D voor video en web |
| `/subtitle-generator` | Ondertitels |
| `/social-video` | Versies per social platform |
| `/commercial-video` | Bedrijfsreclame |
| `/website-builder` | Complete website |
| `/app-designer` | Mobiele apps en web-apps ontwerpen |
| `/ui-review` | UI/UX-review |
| `/skill-manager` | Skills beheren |
| `/system-check` | Omgeving controleren |
| `/component-library` | UI-componenten met licentiecontrole |

**Gereedschap**:

| Groep | Skills |
|---|---|
| Video | `ffmpeg-studio`, `remotion-video`, `hyperframes-video`, `motion-canvas`, `threejs-3d`, `manim-animation`, `roughjs-animation`, `gsap-motion`, `animejs-motion`, `mojs-effects`, `whisperx-subtitles`, `auto-editor` |
| Website | `website-designer`, `website-animator`, `website-developer` |
| Regie | `creative-director` (routeert nu ook naar de workflow-skills en de officiële skills) |

Elke `SKILL.md` bevat:
- naam en beschrijving;
- gebruik en praktische voorbeelden;
- installatievereisten;
- officiële documentatie;
- foutdetectie;
- testprocedure;
- beveiliging;
- onderhoud en updates.

Elke skill heeft ook een eigen `tests/test.sh`.

Nieuwe scripts in deze ronde:

| Script | Functie |
|---|---|
| `ui-review/scripts/review.mjs` | Screenshots op mobiel, tablet en desktop, Unslop-detectie, axe-audit, tikdoelen, tekstgrootte, horizontale scroll, reduced motion → `REVIEW.md` |
| `system-check/scripts/check.sh` | Systeemcontrole, ook met `--json` (`doctor.sh` roept dit aan) |
| `skill-manager/scripts/manage.py` | `list`, `check-updates`, `deps`, `validate`, `test`, `backup`, `backups`, `restore`, `repair`, `update`, `install-official`. Alles wat iets wijzigt is standaard een dry-run; pas `--confirm` voert het uit. |
| `component-library/scripts/check-licenses.mjs` | Licentiecontrole: toegestaan, controleren of geweigerd |
| `component-library/templates/react-ui` | React + Radix + Tailwind + Lucide + Motion in shadcn-stijl |
| `subtitle-generator/scripts/subtitles.py` | Transcriberen → QC → inbranden of zacht ondertitelspoor |
| `social-video/scripts/safezone.py` | Controlebeeld met de veilige zones van TikTok, Reels en Shorts |

Uitbreidingen van de videostudio:
- Eigen videoclips door foto's heen gebruiken.
- Logo en huisstijl.
- Platformpresets: YouTube, Shorts, TikTok, Reels, Instagram, Facebook, LinkedIn, web.
- Nieuwe commando's: `trim`, `preview`, `logo`, `platforms`.
- `produce.py` ondersteunt `platforms`, `media`, `logo` en `preview`.

Gevonden en opgelost tijdens het testen:
- `produce.py` crashte bij `res: 720`. Opgelost: de formaten komen nu uit `studio.py`, en `res` wordt gevalideerd.
- Te laag contrast (3,96:1) in het nieuwe React-sjabloon, gevonden door ui-review. Opgelost: de accentkleur is nu #a3432f (5,6:1).

## 5. Zelftests (alle skills, geïnstalleerde versie)

Commando: `HYPERFRAMES_CLI_TEST=1 bash run-tests.sh --installed`. Het volledige verslag staat in `TEST-REPORT.md`.

| Skill | Resultaat | Geslaagd | Mislukt | Overgeslagen | Duur |
|---|---|---|---|---|---|
| system-check | ✔ geslaagd | 4 | 0 | 0 | 2s |
| skill-manager | ✔ geslaagd | 16 | 0 | 0 | 2s |
| website-designer | ✔ geslaagd | 5 | 0 | 0 | 0s |
| ffmpeg-studio | ✔ geslaagd | 34 | 0 | 0 | 73s |
| whisperx-subtitles | ✔ geslaagd | 10 | 0 | 0 | 5s |
| auto-editor | ✔ geslaagd | 8 | 0 | 0 | 3s |
| manim-animation | ✔ geslaagd | 4 | 0 | 0 | 8s |
| hyperframes-video | ✔ geslaagd | 5 | 0 | 0 | 4s |
| gsap-motion | ✔ geslaagd | 5 | 0 | 0 | 5s |
| animejs-motion | ✔ geslaagd | 4 | 0 | 0 | 4s |
| mojs-effects | ✔ geslaagd | 6 | 0 | 0 | 4s |
| roughjs-animation | ✔ geslaagd | 4 | 0 | 0 | 3s |
| threejs-3d | ✔ geslaagd | 4 | 0 | 0 | 6s |
| remotion-video | ✔ geslaagd | 5 | 0 | 0 | 32s |
| motion-canvas | ✔ geslaagd | 5 | 0 | 0 | 19s |
| website-animator | ✔ geslaagd | 4 | 0 | 0 | 37s |
| website-developer | ✔ geslaagd | 5 | 0 | 0 | 14s |
| creative-director | ✔ geslaagd | 10 | 0 | 0 | 70s |
| component-library | ✔ geslaagd | 6 | 0 | 0 | 17s |
| ui-review | ✔ geslaagd | 7 | 0 | 0 | 15s |
| website-builder | ✔ geslaagd | 10 | 0 | 0 | 62s |
| app-designer | ✔ geslaagd | 6 | 0 | 0 | 0s |
| video-studio | ✔ geslaagd | 7 | 0 | 0 | 41s |
| video-editor | ✔ geslaagd | 13 | 0 | 0 | 28s |
| motion-designer | ✔ geslaagd | 15 | 0 | 0 | 7s |
| 3d-animation | ✔ geslaagd | 6 | 0 | 0 | 10s |
| subtitle-generator | ✔ geslaagd | 10 | 0 | 0 | 14s |
| social-video | ✔ geslaagd | 13 | 0 | 0 | 8s |
| commercial-video | ✔ geslaagd | 7 | 0 | 0 | 48s |

**Totaal: 29/29 skills geslaagd, 238 controles geslaagd, 0 mislukt, 0 overgeslagen.** Ook de officiële HyperFrames-CLI is getest (lint).

## 6. Praktijktests

| # | Test | Resultaat | Bewijs |
|---|---|---|---|
| 1 | Professionele voorbeeldwebsite | ✔ | `examples/website-demo` ("Zuiderzon Creatief"): build, audit 35/35, ui-review GOEDGEKEURD, screenshots bekeken. Ook `website-builder`: scaffold → build → volledige review. |
| 2 | Ontwerp controleren met Unslop Anything | ✔ | Eerste scan: 8 bevindingen (slop-gradient, decoratieve nummering ×3, template-interpunctie, Inter als standaardfont, hover-scale, tracked-caps-label). Na de aanpassingen: schoon (exit 0). Ook het sjabloon `vite-site` en het React-sjabloon zijn schoon. |
| 3 | Korte Remotion-video | ✔ | `remotion-video`-test: typecheck, still, render LogoReveal, beeld niet leeg. Dit gebruikt een bestaande Chromium, omdat downloaden van remotion.media hier geblokkeerd is. |
| 4 | HyperFrames-video | ✔ | Officiële CLI: `init --example warm-grain --resolution portrait --skip-skills` + `render`. Resultaat: 10,0 s, 1080×1920, H.264, frame bekeken. Er zijn geen extra skills geïnstalleerd en er is geen telemetrie verstuurd. Daarnaast `hyperframes lint` en de lokale renderer. |
| 5 | 3D-animatie | ✔ | `3d-animation`: Three.js-logo als MP4 (niet leeg) en als transparante MOV (alfakanaal), met software-rendering. |
| 6 | Motion Canvas-animatie | ✔ | `motion-canvas`: headless render 1920×1080 via Vite + Playwright. |
| 7 | Automatische ondertitels | ✔ | `subtitle-generator`: transcriptie, SRT/VTT/ASS, QC, inbranden, zacht spoor en Arabisch (RTL). Lange test: Nederlandse ondertitels ingebrand en zichtbaar. De QC markeerde terecht herkenningsfouten ("ontwik", "wakmanschap") in de synthetische testspraak. |
| 8 | Automatische videobewerking | ✔ | `video-editor` + `auto-editor`: stiltes eerst geanalyseerd en daarna ingekort, waarbij het origineel intact bleef; daarna trim, titel, logo, export en QC. |
| 9 | FFmpeg-export | ✔ | Platformexports gecontroleerd: 16:9, 9:16, 1:1, 4:5 en 4K. **Lange video:** 75 s, 1920×1080, met 7 foto's, 1 eigen clip, logo, titel, CTA, voice-over, muziek, ingebrande ondertitels en preview. QC GOEDGEKEURD (−15,1 LUFS, true peak −1,4 dBTP). Rendertijd 4 min 36 s op 4 CPU's. |
| 10 | Skills herkend door Claude Code | ✔ | Alle 29 eigen skills en de 19 officiële skills staan in de skillslijst van Claude Code. `manage.py validate`: 0 problemen bij de beheerde skills. |

## 7. Problemen en ontbrekende onderdelen (eerlijk overzicht)

**Niet in deze omgeving getest:**
- **Geen GPU.**
  - Whisper `large-v3`, CUDA en 4K-renders met GPU-versnelling zijn niet getest.
  - Op CPU werkt alles, maar trager. Reken op ongeveer 4–5 minuten per minuut Full HD-video met ondertitels.
- **WhisperX is niet geïnstalleerd.** Het vereist PyTorch (enkele GB). faster-whisper wordt gebruikt en ondersteunt nl, en, ar, pl en tr.
  - WhisperX levert betere woorduitlijning en sprekerherkenning (met `HF_TOKEN`).
  - Installeren kan in de venv als je dat wilt.
- **Pools en Turks:**
  - De transcriptie werkt (Whisper-modellen).
  - De hunspell-woordenboeken `pl` en `tr` ontbreken, dus de spellingcontrole wordt voor die talen overgeslagen.
  - Installeren: `sudo apt install hunspell-pl hunspell-tr`; dit vereist toestemming voor een systeemwijziging.
- **LaTeX ontbreekt.** Manim `MathTex` werkt daardoor niet; `Text` werkt wel.
- **Windows (`install.ps1`) en macOS zijn niet getest.** Deze container draait Linux. Op Windows draaien de tests via Git Bash of WSL.

**Uitgezocht en verklaard:**
- **Netwerk in deze container:**
  - remotion.media (de Chrome-download van Remotion) en unpkg.com zijn geblokkeerd.
  - De Remotion-test gebruikt daarom automatisch de bestaande Playwright-Chromium.
  - Op je eigen computer speelt dit niet.
- **Unslop-timingtest:** 1 van de 839 upstream-tests faalt door een trage VM. Dit is geen functionele fout.

**Validatiemeldingen bij skills die niet door deze set worden beheerd** (niets aan gewijzigd):
- Bij `session-start-hook` wijkt de naam in de frontmatter af van de mapnaam.
- `synced` heeft geen `SKILL.md`.

**Bewust niet gedaan:**
- Generatieve AI-video (bewegende personen) is niet ingebouwd. Dat kan alleen via een betaalde dienst, na je toestemming, met een sleutel in een omgevingsvariabele.
- Er is niets gepubliceerd, geüpload of gedeployed.

## 8. Gebruiksvoorbeelden

```text
/video-studio      Maak van deze 10 foto's en 2 clips een TikTok en YouTube-versie van 30 s met mijn logo en Nederlandse ondertitels.
/video-editor      Haal de stiltes uit vlog.mp4 en maak er een Short van.
/subtitle-generator Zet Arabische ondertitels onder interview.mp4.
/social-video      Maak van promo.mp4 versies voor Reels, LinkedIn en Facebook en controleer de veilige zones.
/commercial-video  Reclame van 30 s voor mijn bakkerij.
/motion-designer   Animeer mijn logo (logo.svg) voor een intro van 5 s, ook als transparante overlay.
/3d-animation      Maak mijn logo 3D en laat het draaien, 4K.
/website-builder   Bouw een website voor mijn schoonmaakbedrijf met offerteformulier.
/ui-review         Review mijn site in ./dist en maak hem minder AI-achtig.
/app-designer      Maak mijn Expo-app native op iOS en Android.
/skill-manager     Zijn er updates voor mijn skills?
/system-check      Werkt alles?
```

## 9. Onderhoud

| Taak | Commando |
|---|---|
| Overzicht | `python3 ~/.claude/skills/skill-manager/scripts/manage.py list` |
| Updates zien (wijzigt niets) | `… manage.py check-updates` |
| Bijwerken (na toestemming) | `… manage.py update <groep\|skill>` → review → `--confirm` |
| Afhankelijkheden | `… manage.py deps` |
| Testen | `… manage.py test --all` of `bash run-tests.sh --installed` |
| Repareren | `… manage.py repair <skill>` → `--confirm` |
| Back-ups | `… manage.py backups` / `restore <tijd> [skill] --confirm` |
| Systeem | `bash ~/.claude/skills/system-check/scripts/check.sh` |
| Op een andere computer | `git clone …; cd claude-skills; ./install.sh --official` (Windows: `.\install.ps1 -Official`) |

**Terugdraaien:**
- Elke installatie en wijziging maakt eerst een back-up in `~/.claude/skills-backup/<tijd>/`.
- Officiële skills verwijderen = de betreffende mappen uit `~/.claude/skills` halen.
- De studio-tools staan los in `~/.claude/studio` en zijn met één map te verwijderen.
