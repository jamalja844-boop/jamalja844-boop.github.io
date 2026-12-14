---
name: component-library
description: Kiest en bouwt UI-componenten voor React/Next.js/Vite-projecten met shadcn/ui, Radix UI, Tailwind CSS, Lucide-iconen, Motion (Framer Motion), Magic UI en Aceternity UI - met licentiecontrole per pakket en per gekopieerd component, toegankelijke primitives (focus, toetsenbord, aria), eigen design tokens in plaats van standaardlook, en een werkend sjabloon (Button, Card, Dialog). Gebruik bij het opzetten van een componentenbibliotheek, het toevoegen van knoppen/dialogen/menu's/formulieren, of als de gebruiker vraagt welke UI-bibliotheek te gebruiken. Use for component libraries, shadcn/ui, Radix, Tailwind components and license checks.
---

# Componentenbibliotheek

## Keuzehulp
| Behoefte | Kies | Licentie | Opmerking |
|---|---|---|---|
| Basiscomponenten (knop, dialoog, menu, tabs, formulier) | **shadcn/ui** (code wordt in je project gekopieerd) | MIT | `npx shadcn@latest init` / `add button dialog` |
| Toegankelijke primitives zonder stijl | **Radix UI** (`@radix-ui/react-*`) | MIT | focus-trap, Escape, aria; basis van shadcn |
| Styling | **Tailwind CSS 4** | MIT | tokens in `@theme` |
| Iconen | **Lucide** (`lucide-react`) | ISC | importeer per icoon (tree-shaking) |
| Animatie in React | **Motion** (`motion/react`) | MIT | respecteer `useReducedMotion()` |
| Opvallende secties (marquee, bento, animated beam) | **Magic UI** | MIT | spaarzaam gebruiken; controleer met ui-review |
| Effecten (spotlight, 3D-card, parallax) | **Aceternity UI** | eigen licentie; Pro-componenten betaald | **controleer de licentie per component** op de site vóór gebruik; geen Pro-code zonder aankoop |

Regels:
- **Licentie eerst.** Gebruik alleen componenten waarvan de licentie bij het project past. Na `npm install`:
  `node ~/.claude/skills/component-library/scripts/check-licenses.mjs . --prod` (alleen wat in de site terechtkomt).
  MIT/ISC/BSD/Apache-2.0 zijn toegestaan; MPL/LGPL/onbekend = controleren; GPL/AGPL/SSPL/NC = geweigerd tenzij de gebruiker anders besluit.
  Gekopieerde code (shadcn, Magic UI, Aceternity) staat niet in `node_modules`: zet de bron en licentie als commentaar bovenaan het bestand.
- **Geen standaardlook.** Pas tokens aan (kleur, radius, font) via `website-designer`. Geen paarse gradients of Inter als standaard; laat `ui-review` (Unslop Anything) controleren.
- **Toegankelijkheid.** Gebruik Radix-primitives voor dialoog/menu/tabs i.p.v. zelfgebouwde `div`s; tikdoelen ≥ 44 px; zichtbare focus.
- **Beweging** alleen functioneel en altijd met `prefers-reduced-motion`.
- Installeer pakketten **in het project** (`npm i -E …`, exacte versies), niet globaal.

## Sjabloon
`templates/react-ui`: Vite 8 + React 19 + TypeScript + Tailwind 4 + Radix Dialog/Slot + Lucide + Motion + `cn()` (clsx + tailwind-merge),
shadcn-compatibele `components.json`, en Button / Card / Dialog in shadcn-stijl met eigen tokens.
```bash
cp -r ~/.claude/skills/component-library/templates/react-ui ./mijn-ui && cd mijn-ui
npm install && npm run dev          # http://localhost:5173
npm run build                        # typecheck + productiebuild
node ~/.claude/skills/component-library/scripts/check-licenses.mjs . --prod
node ~/.claude/skills/ui-review/scripts/review.mjs --dir dist --src src --out ui-review
npx shadcn@latest add tabs dropdown-menu   # meer shadcn-componenten (haalt code van ui.shadcn.com)
```
Next.js: `npx create-next-app@latest --ts --tailwind --app` en daarna `npx shadcn@latest init`; zet dezelfde tokens in `app/globals.css`.

## Voorbeelden
- "Voeg een contactdialoog toe" → `npx shadcn@latest add dialog form input` (of gebruik `dialog.tsx` uit het sjabloon) → labels + validatie → ui-review.
- "Ik wil een bento-grid zoals Magic UI" → MIT, code kopiëren met bronvermelding, tokens aanpassen, review.
- "Gebruik dat Aceternity-effect" → eerst licentie op de componentpagina controleren en aan de gebruiker voorleggen.

## Installatievereisten
Node.js ≥ 20, npm. Netwerk naar registry.npmjs.org; `npx shadcn add` haalt componenten van ui.shadcn.com.

## Foutdetectie
- `Cannot find module '@/…'` → alias `@` ontbreekt in `vite.config.ts`/`tsconfig.json` (zie sjabloon).
- Tailwind-klassen werken niet → `@import "tailwindcss";` bovenaan de CSS en de `@tailwindcss/vite`-plugin.
- shadcn-CLI faalt zonder netwerk → kopieer het component handmatig uit de documentatie of gebruik het sjabloon.
- `check-licenses` exit 1 → lees de lijst; bespreek elk "controleren"/"geweigerd"-pakket met de gebruiker.

## Testprocedure
`bash ~/.claude/skills/component-library/tests/test.sh`: kopieert het sjabloon, `npm install`, typecheck + build, licentiecontrole (productie), en een UI-review (Unslop + axe) op de build.

## Beveiliging
- Exacte versies (`-E`) en lockfile committen; `npm audit` bij oplevering.
- Geen API-sleutels in client-code (alles in de bundel is openbaar); geheimen alleen server-side via omgevingsvariabelen.
- Kopieer geen code van onbekende bronnen; controleer gekopieerde componenten op externe scripts of tracking.

## Onderhoud & updates
`npm outdated` per project; skill-manager `check-updates` toont de nieuwste versies. Update één pakket tegelijk, bouw en draai ui-review.
Documentatie: shadcn/ui (ui.shadcn.com/docs), Radix (radix-ui.com/primitives), Tailwind (tailwindcss.com/docs), Lucide (lucide.dev), Motion (motion.dev), Magic UI (magicui.design), Aceternity UI (ui.aceternity.com).
