---
name: video-studio
description: Startpunt voor elke videoproductie - van eigen foto's, eigen videoclips, logo, voice-over en gelicentieerde muziek naar MP4's voor YouTube, Shorts, TikTok, Reels, Facebook, LinkedIn, websites en bedrijfsreclames, 1 tot 15 minuten, 16:9 / 9:16 / 1:1, Full HD of 4K, met automatische ondertitels, overgangen, lokale previews en kwaliteitscontrole. Kiest automatisch de juiste tools (ffmpeg-studio, creative-director, Remotion, HyperFrames, Motion Canvas, Three.js, Manim, GSAP, Anime.js, mo.js, Rough.js, WhisperX, auto-editor) en werkt lokaal. Gebruik bij "maak een video", "promofilmpje", "video van mijn foto's", "zet dit om naar TikTok/Reels". Use as the entry point for any video production.
---

# Video-studio (workflow)

Alles draait lokaal. **Vraag toestemming** vóór betaalde diensten (HeyGen, ElevenLabs, generatieve video), vóór het versturen van bestanden naar buiten, en vóór publiceren.

## 1. Intake (vraag wat ontbreekt)
Doel en kanaal · duur (1 s–15 min) · platform(s) · materiaal (foto's, eigen clips, logo, huisstijlkleuren/font) · tekst (titel, CTA) ·
voice-over (eigen opname / tekst voor TTS / geen) · muziek (eigen of rechtenvrij met licentie) · ondertitels en taal (nl, en, ar, pl, tr) · Full HD of 4K.

## 2. Tool kiezen
| Opdracht | Route |
|---|---|
| Foto's en/of eigen clips → reclamefilm, slideshow, social clip | `creative-director/scripts/produce.py` met type `photo-promo` (ffmpeg-studio) |
| Talking-head/vlog/podcast opschonen | skill `video-editor` (auto-editor + ondertitels) |
| Geanimeerde tekst, logo, motion graphics | skill `motion-designer` (GSAP/Anime.js/mo.js/Rough.js via HyperFrames-renderer, Motion Canvas, Manim) |
| 3D-logo, productrotatie | skill `3d-animation` (Three.js) |
| Templatevideo's in serie, React-team | Remotion (officiële skills `remotion-*`, sjabloon `remotion-video`) |
| HTML-compositie, overlays, captions, registry-blokken | officiële skill `hyperframes` (+ `hyperframes-cli`, `hyperframes-registry`) |
| Alleen ondertitels | skill `subtitle-generator` |
| Platformversies + veilige zones | skill `social-video` |
| Reclame met script, storyboard, merk | skill `commercial-video` |
| YouTube Live/OBS-loop | `produce.py` type `live-loop` |

## 3. Productie via een brief
```bash
cp ~/.claude/skills/creative-director/templates/brief.example.json brief.json   # invullen
PY=~/.claude/studio/.venv/bin/python
$PY ~/.claude/skills/creative-director/scripts/produce.py brief.json --dry-run   # plan tonen
$PY ~/.claude/skills/creative-director/scripts/produce.py brief.json --out productie/
```
Belangrijke velden: `media` (foto's + clips door elkaar), `platforms` (`youtube shorts tiktok reels instagram facebook linkedin web`) of `formats` (`16:9 9:16 1:1`),
`res` (1080 of 2160), `duration`, `title`, `cta`, `logo`, `logo_pos`, `voice`, `music`, `subtitles {lang, burn}`, `preview: true` (480p-preview per versie).
Uitvoer: `<naam>_<platform>_1080p.mp4`, previews, `manifest.json` (QC per bestand, `published: false`) en `RAPPORT.md`.

## 4. Controle en oplevering
- QC (`ffmpeg-studio/scripts/qc.py`): resolutie, fps, duur, loudness (−14 LUFS), zwart/bevroren beeld, ondertitels (leessnelheid, spelling).
- Bekijk zelf frames: `studio.py thumbnail video.mp4 -o frame.jpg --at 3` en lees het beeld; social: `social-video/scripts/safezone.py`.
- Lever lokale bestanden + previews op. **Niet uploaden of publiceren zonder expliciete toestemming.**

## Voorbeelden
- "Maak van deze 8 foto's en 2 clips een TikTok en een YouTube-versie van 30 s met mijn logo" → brief met `media`, `platforms: [tiktok, youtube]`, `logo`, `music` → produce.py.
- "15 minuten bedrijfsvideo in 4K" → `res: 2160`, `duration: 900`; render duurt lang op CPU: eerst `preview: true` laten goedkeuren.
- "Arabische ondertitels" → `subtitles: {lang: "ar", burn: true}` (RTL via libass, Noto Naskh Arabic).

## Installatievereisten
FFmpeg (libass), Python-venv `~/.claude/studio/.venv` (faster-whisper, auto-editor, manim), Node ≥ 20 + Playwright (HTML-renders). Controle: skill `system-check`.

## Foutdetectie
- `Ontbrekende bestanden` → paden in de brief zijn relatief aan de map van de brief.
- Waarschuwing `langer dan platformmaximum` → inkorten of ander platform.
- QC `AFGEKEURD` → `RAPPORT.md` lezen (bijv. loudness, resolutie) en opnieuw renderen.
- 4K/lange video traag → GPU ontbreekt; eerst preview, daarna 's nachts renderen.

## Testprocedure
`bash ~/.claude/skills/video-studio/tests/test.sh`: maakt testmateriaal, produceert een TikTok- én YouTube-versie (foto + videoclip + logo + muziek + preview) en controleert resolutie en QC.

## Beveiliging
Lokale verwerking; geen uploads. Muziek alleen met licentie (eigen, rechtenvrij met bewijs, of gelicentieerd) — leg de bron vast in het rapport.
Gebruik geen foto's/stemmen van personen zonder toestemming. API-sleutels voor optionele diensten alleen via omgevingsvariabelen (`.env`, rechten 600), nooit in briefs of code.

## Onderhoud & updates
Tools en officiële skills via `skill-manager`. Documentatie: FFmpeg (ffmpeg.org), Remotion (remotion.dev/docs), HyperFrames (github.com/heygen-com/hyperframes), YouTube/TikTok/Meta specificaties in hun helpcentra.
