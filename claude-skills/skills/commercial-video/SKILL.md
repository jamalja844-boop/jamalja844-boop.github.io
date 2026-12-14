---
name: commercial-video
description: Bedrijfsreclame en commerciële video's van briefing tot oplevering - doel en doelgroep, kernboodschap, script met hook-probleem-oplossing-bewijs-CTA, storyboard per shot, huisstijl (logo, kleuren, fonts), materiaalplan (eigen foto's/clips, motion graphics, 3D), voice-over, gelicentieerde muziek, productie via de studio-skills, versies per kanaal (YouTube, socials, website, narrowcasting), QC en een opleverrapport met licenties. Gebruik bij "reclamefilm", "bedrijfsvideo", "advertentie", "promotievideo voor mijn bedrijf", "commercial". Use for commercials and branded business videos.
---

# Commercial-video (workflow)

## 1. Briefing (schriftelijk vastleggen in `briefing.md`)
Bedrijf en product · doel (naamsbekendheid, leads, verkoop, werving) · doelgroep · kernboodschap in één zin · aanbod/CTA (URL, telefoon, actiecode) ·
kanalen en lengtes (bijv. 30 s YouTube, 15 s Reels, 6 s bumper) · huisstijl (logo-SVG/PNG, kleuren, fonts) · beschikbaar materiaal · tone of voice · taal/talen · deadline.
Claims (prijzen, "beste", resultaten) alleen als de klant ze kan onderbouwen.

## 2. Script en storyboard
Structuur 30 s: **hook** (0–3 s) → **probleem** (3–8) → **oplossing/product** (8–20) → **bewijs** (20–25: review, cijfer, logo's) → **CTA + logo** (25–30).
Storyboard als tabel: shot · tijd · beeld (eigen foto/clip, motion graphic, 3D) · tekst op beeld · voice-over · geluid. Laat de gebruiker het script goedkeuren vóór productie.

## 3. Productie (kies per shot)
| Shot | Skill |
|---|---|
| Foto's/eigen clips met beweging, overgangen, titel, CTA, logo | `video-studio` → `produce.py` (photo-promo) |
| Logo-animatie, kinetische tekst, lower-thirds | `motion-designer` |
| 3D-product of -logo | `3d-animation` |
| Uitleg/infographic | `motion-designer` (Motion Canvas / Manim) |
| Voice-over | eigen opname → `video-editor voiceclean`; TTS-diensten alleen na toestemming (kosten) |
| Ondertitels | `subtitle-generator` |
| Samenvoegen en mixen | `video-editor` (`concat`, `mix` met ducking, −14 LUFS) |
| Versies per kanaal | `social-video` (presets + safezones) |

## 4. Muziek en licenties (verplicht)
Alleen: eigen muziek, rechtenvrije muziek met licentiebewijs (bijv. bibliotheek met commerciële licentie), of gelicentieerde muziek.
Leg per track vast: titel, bron, licentie, gebruiksrecht (commercieel/online/tv). Geen muziek "van YouTube/Spotify". Hetzelfde voor stockbeeld, fonts en 3D-modellen.
Remotion-gebruik door bedrijven > 3 medewerkers vereist een Remotion company license (zie officiële skill `remotion-license`).

## 5. Oplevering
`produce.py` levert per kanaal een MP4 + preview + QC; voeg toe aan `RAPPORT.md`: script, storyboard, gebruikte assets en licenties, QC-uitslagen.
Bekijk zelf minimaal 3 frames per versie. **Niet publiceren of als advertentie inzetten zonder expliciete toestemming.**

## Voorbeelden
- "Reclame van 30 s voor mijn bakkerij met deze foto's" → briefing → script → brief met `media`, `title`, `cta`, `logo`, `music` (licentie!) → 16:9 + 9:16 + 1:1.
- "Bedrijfsvideo van 3 minuten met interviews" → `video-editor` (stiltes, ondertitels) + motion-designer (titels) + concat + mix.

## Installatievereisten
Zie `video-studio` en `system-check` (FFmpeg/libass, studio-venv, Node + Playwright).

## Foutdetectie
- QC afgekeurd → `RAPPORT.md`; meestal loudness of duur. Opnieuw mixen met `mix --lufs -14`.
- CTA onleesbaar → tekst ≥ 2 s in beeld, contrast controleren, safezone voor 9:16.
- Logo wazig → gebruik SVG of PNG ≥ 1000 px breed met transparantie.

## Testprocedure
`bash ~/.claude/skills/commercial-video/tests/test.sh`: produceert een korte commercial (foto's + clip + titel + CTA + logo + muziek) in 16:9 en 9:16 via een brief en controleert QC, manifest (`published: false`) en rapport.

## Beveiliging
Klantmateriaal blijft lokaal; geen uploads naar AI- of stockdiensten zonder toestemming. Geen sleutels in briefs. Geen misleidende claims of nagebootste personen/merken.

## Onderhoud & updates
Zie `skill-manager`. Documentatie: Reclamecode (reclamecode.nl), EBU R128 (loudness), platform-advertentiespecificaties (Google Ads, Meta, LinkedIn, TikTok).
