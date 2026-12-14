# Testrapport studio-skills

- Datum: 2026-12-14 02:46
- Systeem: Linux x86_64; Node v22.23.5; Python 3.13.18; ffmpeg version 6.1.1-3ubuntu5
- Skills-map: `/root/.claude/skills`

| Skill | Resultaat | Geslaagd | Mislukt | Overgeslagen | Duur |
|---|---|---|---|---|---|
| website-designer | ✔ geslaagd | 5 | 0 | 0 | 1s |
| ffmpeg-studio | ✔ geslaagd | 25 | 0 | 0 | 52s |
| whisperx-subtitles | ✔ geslaagd | 10 | 0 | 0 | 4s |
| auto-editor | ✔ geslaagd | 8 | 0 | 0 | 3s |
| manim-animation | ✔ geslaagd | 4 | 0 | 0 | 6s |
| hyperframes-video | ✔ geslaagd | 4 | 0 | 1 | 4s |
| gsap-motion | ✔ geslaagd | 5 | 0 | 0 | 5s |
| animejs-motion | ✔ geslaagd | 4 | 0 | 0 | 2s |
| mojs-effects | ✔ geslaagd | 6 | 0 | 0 | 4s |
| roughjs-animation | ✔ geslaagd | 4 | 0 | 0 | 4s |
| threejs-3d | ✔ geslaagd | 4 | 0 | 0 | 6s |
| remotion-video | ✔ geslaagd | 5 | 0 | 0 | 36s |
| motion-canvas | ✔ geslaagd | 5 | 0 | 0 | 25s |
| website-animator | ✔ geslaagd | 4 | 0 | 0 | 34s |
| website-developer | ✔ geslaagd | 5 | 0 | 0 | 14s |
| creative-director | ✔ geslaagd | 8 | 0 | 0 | 46s |

## Details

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
Resultaat ffmpeg-studio: 25 geslaagd, 0 mislukt, 0 overgeslagen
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
  ○ overgeslagen: officiële HyperFrames-CLI (zet HYPERFRAMES_CLI_TEST=1)
Resultaat hyperframes-video: 4 geslaagd, 0 mislukt, 1 overgeslagen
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
  ✔ voorbeeldbrief is geldige JSON
Resultaat creative-director: 8 geslaagd, 0 mislukt, 0 overgeslagen
```

