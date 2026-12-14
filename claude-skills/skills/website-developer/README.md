# Website-developer

Productieklare websites: Vite + TypeScript + Tailwind v4 + GSAP + Three.js (lazy), SEO (meta, OG, JSON-LD, sitemap), CSP, toegankelijk formulier met honeypot en rate-limit, en een audit (SEO, axe WCAG 2.1 AA, LCP/CLS, geheimen-scan). Voor apps met server-rendering: Next.js (zie SKILL.md).

In Claude Code: typ `/website-developer` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/website-developer` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`) en axe-core 4.14.1 voor de audit

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
bash ~/.claude/skills/website-developer/scripts/new-site.sh mijn-site && cd mijn-site
npm run dev
npm run build && node ~/.claude/skills/website-developer/scripts/audit.mjs --dir dist --screenshots shots/
```

## Licenties

vite 8.4.2, tailwindcss 4.3.5, typescript 5.9.3 (MIT/Apache-2.0); axe-core (MPL-2.0); GSAP (Standard No-Charge); three (MIT).

## Foutafhandeling

- Formulier verstuurt niet: zet `VITE_FORM_ENDPOINT` in `.env` (staat in .gitignore) en voeg het domein toe aan `connect-src` in de CSP.
- Audit FAIL op CSP na toevoegen van een externe dienst: breid de CSP-meta in `index.html` gericht uit.
- Publiceren (GitHub Pages, Netlify, Vercel …) gebeurt nooit automatisch — alleen na jouw expliciete toestemming.

## Test

```bash
bash ~/.claude/skills/website-developer/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
