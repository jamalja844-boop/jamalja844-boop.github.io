---
name: social-video
description: Social-media-video's per platform - YouTube, YouTube Shorts, TikTok, Instagram Reels en feed, Facebook en LinkedIn - met de juiste beeldverhouding (9:16, 1:1, 4:5, 16:9), lengte, resolutie, loudness en bitrate, hook in de eerste 2 seconden, ingebrande ondertitels voor kijken zonder geluid, logo, en controle van de veilige zones (tekst niet onder de knoppen van de app). Maakt van één bron meerdere platformversies. Gebruik bij "maak er een TikTok/Reel/Short van", "versies voor alle socials", "LinkedIn-video". Publiceert nooit zelf. Use for platform-specific social media video versions and safe-zone checks.
---

# Social-video (workflow)

## Platformpresets
```bash
PY=~/.claude/studio/.venv/bin/python; S=~/.claude/skills/ffmpeg-studio/scripts/studio.py
$PY $S platforms                                  # overzicht (formaat, resolutie, maximale lengte)
$PY $S export bron.mp4 -o tiktok.mp4 --platform tiktok
$PY $S reframe bron_16x9.mp4 -o reels.mp4 --aspect 9:16 --mode blur   # of crop bij gecentreerd onderwerp
$PY ~/.claude/skills/social-video/scripts/safezone.py reels.mp4 --platform reels -o check.png --at 2
```
| Platform | Formaat | Max. lengte (richtwaarde) | Tips |
|---|---|---|---|
| YouTube | 16:9, tot 4K | geen | eigen thumbnail (`studio.py thumbnail`), hoofdstukken |
| Shorts | 9:16 | ~3 min | loopbaar einde, hook < 2 s |
| TikTok | 9:16 | ~10 min | ondertitels in het midden, niet onderaan |
| Reels | 9:16 | ~3 min | omslagbeeld in 1:1-midden leesbaar |
| Instagram-feed | 4:5 | ~60 s | 4:5 neemt meer schermruimte dan 1:1 |
| Facebook | 1:1 of 4:5 | ~4 min | zonder geluid begrijpelijk |
| LinkedIn | 1:1 of 16:9 | ~10 min | zakelijke ondertitels, logo zichtbaar |
Platformlimieten veranderen; controleer bij twijfel het helpcentrum van het platform.

## Werkwijze
1. Bron maken of kiezen (`video-studio`, `video-editor`, `motion-designer`).
2. Per platform: `produce.py` met `"platforms": ["tiktok","reels","shorts","linkedin"]` (één brief, alle versies) of handmatig `export --platform`.
3. Ondertitels voor 9:16: `subtitle-generator … --vertical --burn` (85 % kijkt zonder geluid).
4. **Veilige zones**: `safezone.py` per versie en bekijk het PNG-bestand; titel, logo en ondertitels moeten binnen het groene kader staan.
5. QC (`qc.py --expect 1080x1920 --lufs -14`), preview (`studio.py preview`) en oplevering met een bijschrift- en hashtagvoorstel.
6. **Niet posten.** Publiceren of inplannen (ook via koppelingen zoals Metricool) alleen na expliciete toestemming per bericht.

## Voorbeelden
- "Maak van mijn YouTube-video drie Shorts" → `video-editor trim` per fragment → `reframe 9:16` → ondertitels `--vertical --burn` → safezone → export shorts.
- "Zelfde promo voor TikTok, Reels en LinkedIn" → brief met `platforms` → produce.py → safezone per versie.

## Installatievereisten
FFmpeg (libass), studio-venv, Node/Playwright alleen voor HTML-animaties. Controle: `system-check`.

## Foutdetectie
- Waarschuwing `langer dan platformmaximum` → inkorten (`trim`) of ander platform.
- Tekst valt in rode zone → titel/ondertitel hoger zetten (ASS `MarginV`) of kleinere tekst.
- Onscherp na reframe → bron is te klein; gebruik `--mode pad` of een hogere bronresolutie.

## Testprocedure
`bash ~/.claude/skills/social-video/tests/test.sh`: exporteert één bron naar tiktok/instagram/linkedin, controleert resoluties en maakt safe-zone-controlebeelden.

## Beveiliging
Geen automatische uploads; geen inloggegevens van social-accounts in bestanden. Muziek: platformbibliotheken gelden alleen binnen dat platform — voor eigen export alleen muziek met licentie. Toestemming van herkenbare personen.

## Onderhoud & updates
Platformwaarden staan in `ffmpeg-studio/scripts/studio.py` (`PLATFORMS`) en `scripts/safezone.py` (`ZONES`); werk ze bij als platforms hun interface wijzigen. Documentatie: YouTube Help (upload-specificaties), TikTok Creator Portal, Meta Business Help Center (Reels-specificaties), LinkedIn Help (videospecificaties).
