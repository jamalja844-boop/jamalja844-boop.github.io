---
name: website-builder
description: Bouwt een complete website van briefing tot geteste oplevering door de juiste skills te combineren - website-designer (huisstijl, tokens, contrast), component-library (shadcn/Radix/Tailwind), website-developer (Vite of Next.js, SEO, formulieren, audit), website-animator (scroll, parallax, 3D, reduced-motion) en ui-review (screenshots, Unslop Anything, WCAG). Voor landingspagina's, bedrijfssites, portfolio's, webshops (frontend) en dashboards. Publiceert nooit zonder toestemming. Gebruik wanneer iemand vraagt "bouw/maak een website", "landingspagina", "webshop", "dashboard" of een redesign. Use to build a full website end-to-end with design, components, animation and review.
---

# Website-builder (workflow)

## Stappen
1. **Briefing** (kort vragen als het onduidelijk is): doel, doelgroep, pagina's, inhoud/teksten, huisstijl (logo, kleuren), talen, voorbeelden die ze mooi vinden, hosting.
   Gebruik `website-designer/templates/design-brief.md`.
2. **Ontwerp** — skill `website-designer`: visuele richting, tokens (`design-tokens.css`), typeschaal (`type-scale.mjs`), contrast (`contrast.mjs`, alles AA).
   Officiële skill `unslop-anything` (`style`) helpt een eigen, niet-generieke stijl te kiezen.
3. **Framework kiezen**
   | Situatie | Kies |
   |---|---|
   | Landingspagina, bedrijfssite, portfolio (statisch, snel) | Vite-sjabloon: `bash ~/.claude/skills/website-developer/scripts/new-site.sh mijn-site` |
   | React-componenten, veel interactie | `component-library/templates/react-ui` |
   | Meerdere routes, SEO per pagina, server-side formulieren, webshop, dashboard met data | Next.js (`npx create-next-app@latest --ts --tailwind --app`) + shadcn/ui |
4. **Bouwen** — skill `website-developer` (+ `component-library`): semantische HTML, één h1, meta/OG/JSON-LD, sitemap, toegankelijke formulieren (validatie, honeypot), CSP, geen geheimen in de client.
   Webshop: gebruik een bestaand platform/API (Shopify, Stripe Checkout, Mollie) — **nooit zelf betaalgegevens verwerken**; sleutels alleen server-side.
5. **Animeren** — skill `website-animator`: GSAP ScrollTrigger, parallax, 3D (`product-viewer`), micro-interacties; altijd `prefers-reduced-motion`, geen layout shift. Controle: `check-motion.mjs`.
6. **Review** — skill `ui-review`: `node ~/.claude/skills/ui-review/scripts/review.mjs --dir dist --src . --out ui-review`.
   **Bekijk de screenshots zelf.** Herhaal 4–6 tot GOEDGEKEURD.
7. **Oplevering** — lokale preview (`npm run preview`), rapport met screenshots en auditresultaten.
   Publiceren/deployen (GitHub Pages, Netlify, Vercel, eigen hosting) **alleen na expliciete toestemming**, met het exacte commando en doel.

## Voorbeelden
- "Maak een website voor mijn schoonmaakbedrijf" → briefing → tokens → Vite-sjabloon → diensten/contact/offerteformulier → animaties licht → review → preview.
- "Dashboard voor mijn verkoopcijfers" → Next.js + shadcn (table, card, chart via Recharts, MIT) → data via server-side API-route met sleutel in `.env.local` → review.
- "Webshop" → Next.js + Shopify Storefront API of Stripe Checkout; productpagina's met JSON-LD `Product`; review + audit.

## Installatievereisten
Node.js ≥ 20, npm, Playwright/Chromium (voor review), en de skills website-designer, website-developer, website-animator, component-library, ui-review, unslop-anything. Controle: skill `system-check`.

## Foutdetectie
- Build faalt → `npm run typecheck` en de foutregel lezen; geen `// @ts-ignore` als oplossing.
- Review AFGEKEURD → de tabel in `ui-review/REVIEW.md` per regel oplossen; contrast via `contrast.mjs`.
- LCP te hoog → afbeeldingen naar AVIF/WebP met `width/height`, three.js lazy laden, fonts `font-display: swap`.

## Testprocedure
`bash ~/.claude/skills/website-builder/tests/test.sh`: scaffoldt een site met `new-site.sh`, bouwt hem en draait de volledige ui-review (moet slagen).

## Beveiliging
Geen geheimen in de frontend; `.env*` in `.gitignore`; CSP; formulieren met server-side validatie en spam-bescherming; afhankelijkheden met exacte versies en licentiecontrole (`component-library/scripts/check-licenses.mjs`). Niets publiceren of DNS/hosting wijzigen zonder toestemming.

## Onderhoud & updates
Per project `npm outdated`; studio-pakketten via `skill-manager`. Documentatie: Vite (vite.dev), Next.js (nextjs.org/docs), Tailwind (tailwindcss.com/docs), GSAP (gsap.com/docs), web.dev (Core Web Vitals), WCAG 2.1.
