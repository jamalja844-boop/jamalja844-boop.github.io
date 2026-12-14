---
name: website-developer
description: Complete, snelle, veilige, toegankelijke en SEO-vriendelijke websites bouwen en testen met Vite of Next.js, TypeScript, Tailwind CSS, GSAP en Three.js - landingspagina's, bedrijfssites, portfolio's, met herbruikbare componenten, veilige formulieren (validatie, honeypot, CSP, geen geheimen in de client), meta/OG/JSON-LD, sitemap, en een geautomatiseerde audit (axe WCAG 2.1 AA, LCP/CLS, JS-fouten, mobiel). Use for building, auditing and shipping websites.
---

# Website Developer

Sjabloon `templates/vite-site/` (Vite 8, TypeScript 5.9, Tailwind CSS 4, GSAP 3.15, three 0.187): een complete
one-page bedrijfssite met 3D-hero (lazy), SplitText-headline, scroll-reveals, parallax, portfolio, stappenplan,
veilig contactformulier, SEO-tags, JSON-LD, sitemap en robots. **Audit-score van het sjabloon: 35/35.**

## Nieuw project
```bash
bash ~/.claude/skills/website-developer/scripts/new-site.sh mijn-site      # kopieert het sjabloon + npm install
cd mijn-site && npm run dev                                                 # http://localhost:5173
npm run build && node ~/.claude/skills/website-developer/scripts/audit.mjs --dir dist --screenshots audit/
```
Next.js kiezen bij: meerdere pagina's met server-rendering, CMS, i18n-routing, API-routes/serverless formulieren.
Scaffold dan met `npx create-next-app@latest --ts --tailwind --eslint --app` en neem tokens, componenten en motion over.

## Definition of done (alle punten moeten slagen)
- `npm run build` zonder fouten; `audit.mjs` geeft GOEDGEKEURD (geen FAIL); axe toont geen serious/critical overtredingen.
- Unieke `<title>` (≤ 60) en meta description (50-160), canonical, OG-tags, één `h1`, `lang`, JSON-LD.
- Mobiel 390 px zonder horizontale scroll, LCP < 2.5 s, CLS < 0.1. Afbeeldingen in AVIF/WebP, met width/height en `loading="lazy"` onder de vouw.
- Formulieren: labels, foutmeldingen in tekst (`aria-live`), honeypot, client- én **server**-validatie, rate-limit en CSRF-bescherming server-side.
- Beveiliging: CSP (bij voorkeur als HTTP-header), `referrer-policy`, geen `innerHTML` met gebruikersinvoer, afhankelijkheden vastgepind, `npm audit`.

## Geheimen
- Alleen `VITE_*`/`NEXT_PUBLIC_*`-variabelen komen in de browser. Zet daar **nooit** API-sleutels in.
- Sleutels in `.env` (staat in `.gitignore`) of in de secret-store van het hostingplatform; `.env.example` zonder waarden.
- `audit.mjs` scant de build op sleutelpatronen (OpenAI, AWS, Google, GitHub, Slack, Stripe, private keys).

## Publiceren
**Nooit automatisch.** Bouw lokaal, laat de audit en screenshots zien, en vraag expliciet toestemming voordat je deployt
(GitHub Pages, Netlify, Vercel, enz.) of DNS/hosting wijzigt.

## Foutafhandeling
- Vite 8 `manualChunks is not a function`: gebruik de functievorm (staat al in het sjabloon).
- De CSP blokkeert een script: voeg geen `unsafe-inline` toe. Verplaats de code naar een bestand of gebruik een hash.
- Audit: `Playwright niet gevonden`: run het installatiescript, of `npm i -D playwright axe-core && npx playwright install chromium`.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Node.js ≥ 20 + npm
- Playwright + Chromium (`~/.claude/studio`, via install.sh)
- axe-core (studio)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/website-developer/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Geen geheimen in de client (audit scant erop); `.env*` in `.gitignore`; CSP; formulieren met server-side validatie. Publiceren/deployen alleen na expliciete toestemming.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- `npm outdated` per project; studio-pakketten via `skill-manager`. `npm audit` vóór oplevering.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- vite.dev
- nextjs.org/docs
- tailwindcss.com/docs
- developer.mozilla.org/docs/Web/HTTP/CSP
- owasp.org/www-project-top-ten
