---
name: gsap-motion
description: Professionele animatie-timelines, overgangen, tekstanimaties (SplitText), scrollanimaties (ScrollTrigger), pinning en parallax met GSAP - voor zowel video (frame-exact naar MP4) als websites. Gebruik voor elke GSAP-timeline, scroll-gedreven animatie, scène-overgang of parallax-effect. Use for GSAP timelines, ScrollTrigger and parallax.
---

# GSAP Motion

GSAP 3.15.1. **Alle plugins zijn gratis** (SplitText, ScrollTrigger, MorphSVG, DrawSVG, ScrollSmoother). Licentie:
"GSAP Standard No-Charge License" (gratis, ook commercieel; niet MIT, zie https://gsap.com/standard-license).

Sjablonen:
- `templates/timeline/`: video met 3 scènes (SplitText-letters, clip-path-reveal, stagger-bounce, wipe-overgang)
- `templates/scroll/`: website met parallax-lagen, gepinde kaarten (ScrollTrigger scrub/pin), reduced-motion

## Video
```bash
cp -r ~/.claude/skills/gsap-motion/templates/timeline ./gsap-video && cd gsap-video && npm install
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --out out/video.mp4
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --aspect 9:16 --out out/video-9x16.mp4
```
Contract: `const tl = gsap.timeline({ paused: true })`, `window.__duration = N` en `window.__seek = (t) => tl.seek(t, false)`.
Gebruik `vmin`-eenheden zodat één pagina in elk formaat werkt.

## Web
- Registreer plugins: `gsap.registerPlugin(ScrollTrigger, SplitText)`.
- Parallax: `gsap.to(layer, { yPercent: X, ease: "none", scrollTrigger: { scrub: true } })`.
- Pinning: `scrollTrigger: { pin: true, end: "+=150%", scrub: 1 }`.
- Altijd `matchMedia("(prefers-reduced-motion: reduce)")` respecteren. Inhoud is standaard zichtbaar (geen FOUC als JS faalt).
- Animeer alleen `transform`/`opacity` (en `clip-path`), geen layout-eigenschappen.

## Timing-vuistregels
UI-micro-interacties 150-300 ms; reveals 600-900 ms met `power3.out`/`expo.out`; staggers 20-120 ms;
scène-overgangen 500-700 ms met `power4.inOut`.

## Foutafhandeling
- Render hangt: je `__seek` geeft de timeline terug. De renderer negeert dat sinds v1, maar schrijf `(t) => { tl.seek(t) }`.
- Elementen springen: een CSS-`transform` op hetzelfde element. Verplaats die naar GSAP (`xPercent`/`yPercent`).
- ScrollTrigger-posities kloppen niet na het laden van afbeeldingen/fonts: `ScrollTrigger.refresh()` na load.

Zie `README.md` en `tests/test.sh`.
