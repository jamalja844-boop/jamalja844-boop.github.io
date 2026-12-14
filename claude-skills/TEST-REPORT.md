# Testrapport studio-skills

- Datum: 2026-12-14 07:32
- Systeem: Linux x86_64; Node v22.23.5; Python 3.13.18; ffmpeg version 6.1.1-3ubuntu5
- Skills-map: `/root/.claude/skills`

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

## Details

### system-check
```
▶ Test: system-check
  ✔ systeemcontrole (vereisten aanwezig)
  ✔   JSON-rapport geldig
  ✔   controleert Claude Code, git, FFmpeg, Playwright, skills
  ✔ onbekende optie geeft fout
Resultaat system-check: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### skill-manager
```
▶ Test: skill-manager
  ✔ list
  ✔ list --json
  ✔ validate (geldig)
  ✔ deps
  ✔ test --quick
  ✔ backup
  ✔ backups tonen
  ✔ beschadigde skill wordt gedetecteerd
  ✔ repair zonder --confirm wijzigt niets (dry-run)
  ✔   nog steeds beschadigd na dry-run
  ✔ repair --confirm herstelt uit bron
  ✔   weer geldig
  ✔ restore dry-run
  ✔ restore --confirm
  ✔ onbekende back-up wordt geweigerd
  ✔ manifest geldig (officiële bronnen vastgepind)
Resultaat skill-manager: 16 geslaagd, 0 mislukt, 0 overgeslagen
```

### website-designer
```
▶ Test: website-designer
  ✔ contrast: donker op licht haalt AA
  ✔ contrast: oranje op wit wordt afgekeurd
  ✔ contrast: alle combinaties (JSON)
  ✔ typeschaal met clamp()
  ✔ design tokens + brief aanwezig
Resultaat website-designer: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### ffmpeg-studio
```
▶ Test: ffmpeg-studio
  ✔ testmateriaal genereren
  ✔ probe
  ✔ foto → video (ken-burns, 3 s)
  ✔   duur ≈ 3 s
  ✔ parallax (2 lagen)
  ✔ reclamefilm: 3 foto's, titel, CTA, voice + muziek (720p, 9 s)
  ✔ QC reclamefilm (resolutie, fps, duur, loudness)
  ✔ QC keurt verkeerde resolutie af
  ✔ reframe naar 9:16 (blur)
  ✔   resolutie 720x1280
  ✔ export 1:1
  ✔   resolutie 720x720
  ✔ export 4K (3840x2160)
  ✔   resolutie 3840x2160
  ✔ naadloze loop + lange versie (live)
  ✔ export live-loop preset (CBR)
  ✔ concat
  ✔   duur ≈ 6 s
  ✔ ondertitels inbranden (zichtbaarheidscontrole)
  ✔ burnsubs weigert onzichtbare ondertitels
  ✔ comprimeren tot 1 MB
  ✔   bestand ≤ 1.1 MB
  ✔ thumbnail
  ✔ gif
  ✔ QC ondertitels (CPS, regellengte, spelling)
  ✔ platformpresets tonen
  ✔ foto's + eigen videoclip + logo, preset TikTok
  ✔   resolutie 720x1280 (9:16)
  ✔ logo-watermerk los
  ✔ trim 0.5-2.5 s
  ✔   duur ≈ 2 s
  ✔ lokale preview (480p)
  ✔ export LinkedIn-preset (1:1)
  ✔   resolutie 720x720
Resultaat ffmpeg-studio: 34 geslaagd, 0 mislukt, 0 overgeslagen
```

### whisperx-subtitles
```
▶ Test: whisperx-subtitles
  ✔ testspraak genereren (en)
  ✔ transcriberen (tiny, en) → srt/vtt/ass/json
  ✔   srt bevat herkende tekst
  ✔   vtt geldig
  ✔ QC ondertitels
  ✔ srt_tools shift +1.5 s
  ✔   tijden verschoven
  ✔ srt_tools to-vtt (RTL)
  ✔ srt_tools extract → vertaalbare tekst
  ✔ srt_tools merge (vertaling terugzetten)
Resultaat whisperx-subtitles: 10 geslaagd, 0 mislukt, 0 overgeslagen
```

### auto-editor
```
▶ Test: auto-editor
  ✔ testspraak met pauze genereren
  ✔ analyse (geen wijzigingen)
  ✔   origineel onaangeroerd + rapport
  ✔ stiltes knippen (--apply, ffmpeg-backend)
  ✔   resultaat korter dan origineel
  ✔ stiltes knippen (auto-editor)
  ✔   resultaat korter dan origineel
  ✔ export tijdlijn voor DaVinci Resolve
Resultaat auto-editor: 8 geslaagd, 0 mislukt, 0 overgeslagen
```

### manim-animation
```
▶ Test: manim-animation
  ✔ scene Infographic (480p)
  ✔ scene Flowchart (480p)
  ✔ scene MultilingualTitle (480p)
  ✔   MP4's aangemaakt
Resultaat manim-animation: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### hyperframes-video
```
▶ Test: hyperframes-video
  ✔ npm install sjabloon promo
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
  ✔ officiële CLI: hyperframes lint
Resultaat hyperframes-video: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### gsap-motion
```
▶ Test: gsap-motion
  ✔ npm install sjabloon timeline
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
  ✔ scroll-sjabloon heeft package.json
Resultaat gsap-motion: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### animejs-motion
```
▶ Test: animejs-motion
  ✔ npm install sjabloon logo-text
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
Resultaat animejs-motion: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### mojs-effects
```
▶ Test: mojs-effects
  ✔ npm install sjabloon effects
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
  ✔ transparante export (ProRes 4444)
  ✔   alfakanaal aanwezig
Resultaat mojs-effects: 6 geslaagd, 0 mislukt, 0 overgeslagen
```

### roughjs-animation
```
▶ Test: roughjs-animation
  ✔ npm install sjabloon sketch
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
Resultaat roughjs-animation: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### threejs-3d
```
▶ Test: threejs-3d
  ✔ npm install sjabloon logo3d
  ✔ render 640x360 (virtuele klok)
  ✔ video heeft beeld (niet leeg)
  ✔ resolutie 640x360
Resultaat threejs-3d: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### remotion-video
```
▶ Test: remotion-video
  ✔ npm install sjabloon promo
  ✔ TypeScript typecheck
  ✔ still (thumbnail)
  ✔ render LogoReveal (1 s, 50%)
  ✔   video heeft beeld
Resultaat remotion-video: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### motion-canvas
```
▶ Test: motion-canvas
  ✔ npm install sjabloon explainer
  ✔ TypeScript typecheck
  ✔ headless render via Vite + Playwright
  ✔   video heeft beeld
  ✔   resolutie 1920x1080
Resultaat motion-canvas: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### website-animator
```
▶ Test: website-animator
  ✔ npm install scroll-story
  ✔ motion-check scroll-story (scroll, CLS, JS-fouten, reduced motion, canvas)
  ✔ npm install product-viewer
  ✔ motion-check product-viewer (scroll, CLS, JS-fouten, reduced motion, canvas)
Resultaat website-animator: 4 geslaagd, 0 mislukt, 0 overgeslagen
```

### website-developer
```
▶ Test: website-developer
  ✔ nieuw project scaffolden (new-site.sh)
  ✔ new-site.sh overschrijft geen bestaande map
  ✔ TypeScript + productie-build
  ✔ audit (SEO, a11y/axe, prestaties, veiligheid)
  ✔ geen geheimen in build
Resultaat website-developer: 5 geslaagd, 0 mislukt, 0 overgeslagen
```

### creative-director
```
▶ Test: creative-director
  ✔ testmateriaal genereren
  ✔ dry-run plan
  ✔ productie 16:9 + 9:16 met QC
  ✔   manifest: niets gepubliceerd
  ✔   alle opleveringen QC goedgekeurd
  ✔   rapport aanwezig
  ✔ te lange duur (>15 min) wordt geweigerd
  ✔ productie per platform (Shorts) met logo en preview
  ✔   preview aanwezig
  ✔ voorbeeldbrief is geldige JSON
Resultaat creative-director: 10 geslaagd, 0 mislukt, 0 overgeslagen
```

### component-library
```
▶ Test: component-library
  ✔ npm install sjabloon react-ui
  ✔ TypeScript + productie-build
  ✔ licenties productie toegestaan (MIT/ISC/Apache)
  ✔   rapport bevat radix/lucide/motion
  ✔ UI-review build (Unslop + WCAG + screenshots)
  ✔ GPL-pakket wordt geweigerd
Resultaat component-library: 6 geslaagd, 0 mislukt, 0 overgeslagen
```

### ui-review
```
▶ Test: ui-review
  ✔ goede pagina wordt goedgekeurd (Unslop + browserchecks)
  ✔   screenshots mobiel/tablet/desktop
  ✔   REVIEW.md + review.json
  ✔ slechte pagina wordt afgekeurd (contrast, alt, scroll)
  ✔   horizontale scroll gevonden
  ✔   ontbrekende alt gevonden
  ✔   Unslop-bevindingen in rapport
Resultaat ui-review: 7 geslaagd, 0 mislukt, 0 overgeslagen
```

### website-builder
```
▶ Test: website-builder
  ✔ scaffold (website-developer/new-site.sh)
  ✔ build
  ✔ volledige UI-review (Unslop, WCAG, SEO, prestaties)
  ✔   screenshots aanwezig
  ✔ animaties respecteren reduced-motion (check-motion)
  ✔ skill website-designer aanwezig
  ✔ skill website-developer aanwezig
  ✔ skill website-animator aanwezig
  ✔ skill component-library aanwezig
  ✔ skill ui-review aanwezig
Resultaat website-builder: 10 geslaagd, 0 mislukt, 0 overgeslagen
```

### app-designer
```
▶ Test: app-designer
  ✔ Unslop (platform mobile) vindt web-achtige patronen
  ✔   bevindingen als JSON
  ✔ skill unslop-anything aanwezig
  ✔ skill ui-review aanwezig
  ✔ skill website-designer aanwezig
  ✔ skill component-library aanwezig
Resultaat app-designer: 6 geslaagd, 0 mislukt, 0 overgeslagen
```

### video-studio
```
▶ Test: video-studio
  ✔ testmateriaal
  ✔ eigen videoclip maken
  ✔ productie TikTok + YouTube (foto's, clip, logo, muziek, preview)
  ✔   TikTok 720x1280
  ✔   YouTube 1280x720
  ✔   previews
  ✔   QC goedgekeurd, niets gepubliceerd
Resultaat video-studio: 7 geslaagd, 0 mislukt, 0 overgeslagen
```

### video-editor
```
▶ Test: video-editor
  ✔ testmateriaal
  ✔ opname maken (beeld + spraak met pauzes)
  ✔   spraak onder beeld (mix)
  ✔ stiltes analyseren (wijzigt niets)
  ✔ stiltes inkorten
  ✔   korter dan origineel
  ✔   origineel onaangeroerd
  ✔ trim
  ✔ titel
  ✔ logo
  ✔ export YouTube 720p
  ✔   1280x720
  ✔ QC
Resultaat video-editor: 13 geslaagd, 0 mislukt, 0 overgeslagen
```

### motion-designer
```
▶ Test: motion-designer
  ✔ GSAP-sjabloon
  ✔ render GSAP 640x360
  ✔   beeld niet leeg
  ✔ Anime.js-sjabloon
  ✔ render Anime.js verticaal 360x640
  ✔   resolutie 360x640
  ✔ Rough.js-sjabloon
  ✔ render Rough.js transparant (MOV)
  ✔ engine-skill gsap-motion aanwezig
  ✔ engine-skill animejs-motion aanwezig
  ✔ engine-skill mojs-effects aanwezig
  ✔ engine-skill roughjs-animation aanwezig
  ✔ engine-skill motion-canvas aanwezig
  ✔ engine-skill manim-animation aanwezig
  ✔ engine-skill hyperframes-video aanwezig
Resultaat motion-designer: 15 geslaagd, 0 mislukt, 0 overgeslagen
```

### 3d-animation
```
▶ Test: 3d-animation
  ✔ Three.js-sjabloon logo3d
  ✔ render 3D-logo 640x360
  ✔   beeld niet leeg
  ✔ transparante 3D-render (MOV)
  ✔   alfakanaal
  ✔ productviewer-sjabloon aanwezig
Resultaat 3d-animation: 6 geslaagd, 0 mislukt, 0 overgeslagen
```

### subtitle-generator
```
▶ Test: subtitle-generator
  ✔ testspraak
  ✔ video met spraak maken
  ✔   audio eronder
  ✔ transcriberen + QC + inbranden + zacht spoor
  ✔   SRT/VTT/ASS
  ✔   ingebrande video
  ✔   zacht ondertitelspoor
  ✔ Arabische SRT inbranden (RTL)
  ✔   uitvoer aanwezig
  ✔ ontbrekend bestand geeft fout
Resultaat subtitle-generator: 10 geslaagd, 0 mislukt, 0 overgeslagen
```

### social-video
```
▶ Test: social-video
  ✔ testmateriaal
  ✔ bron 16:9
  ✔ export TikTok
  ✔   720x1280
  ✔ export Instagram-feed (4:5)
  ✔   4:5
  ✔ export LinkedIn (1:1)
  ✔   720x720
  ✔ veilige zone tiktok
  ✔ veilige zone reels
  ✔ veilige zone shorts
  ✔   controlebeeld 720x1280
  ✔ zones tonen
Resultaat social-video: 13 geslaagd, 0 mislukt, 0 overgeslagen
```

### commercial-video
```
▶ Test: commercial-video
  ✔ testmateriaal
  ✔ productclip
  ✔ commercial 16:9 + 9:16 (clip, titel, CTA, logo, voice, muziek)
  ✔   QC goedgekeurd
  ✔   niets gepubliceerd
  ✔   rapport
  ✔   CTA-frame niet leeg
Resultaat commercial-video: 7 geslaagd, 0 mislukt, 0 overgeslagen
```

