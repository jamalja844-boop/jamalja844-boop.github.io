---
name: premium-design
description: Regisseur voor al het ontwerpwerk. Gebruik deze skill ALTIJD als eerste bij het bouwen, verbeteren of beoordelen van een gebruikersinterface - website, landingspagina, dashboard, CRM/ERP, klanten- of medewerkersportaal, SaaS, webshop, mobiele app (iOS/Android), desktop- of bedrijfssoftware - ook als de gebruiker geen skill noemt. Kiest welke van Hallmark, Unslop, Frontend Design, 21st.dev en Emil Kowalski geldt, in welke volgorde, en bewaakt techniek, veiligheid en bestaande functies. Use for any UI build, redesign, polish or review.
---

# Premium design

De designskills overlappen en spreken elkaar soms tegen. Deze skill bepaalt wie de leiding heeft. Laad per taak één leidende skill plus wat de taak echt nodig heeft, nooit alles tegelijk.

## 1. Kies de leidende skill

| Situatie | Leidend | Daarna |
| --- | --- | --- |
| Nieuwe website, landingspagina of webshop | `hallmark:hallmark` | `emil:animate`, alleen als beweging iets uitlegt |
| Bestaand scherm verbeteren of moderniseren | `unslop:unslop` | `emil:review-animations` |
| Nieuw dashboard, CRM, ERP, portaal of bedrijfssoftware | `frontend-design` | `21st:21st` voor tabellen, filters, formulieren, kalenders |
| Mobiele app (React Native / Expo) | `frontend-design` | `emil:mobile-native`, `emil:animate-expo`, `emil:gestures` |
| Los component in React/Tailwind | `21st:21st` | `emil:emil-design-eng` |
| Trage of haperende animatie | `emil:animation-performance` | |
| Springende layout | `emil:fix-layout-shift` | |
| Grafieken | `dataviz` (als die er is) | |

- Hallmark werkt bewust alleen op een bestaand ontwerp als de gebruiker Hallmark noemt. Gebruik daar dus Unslop.
- Bestaat er een `DESIGN.md`, merkhandleiding of tokenset, dan wint die van elke skill.
- Heeft het platform een eigen ontwerpsysteem (Shopify Polaris, WordPress-beheer), blijf daarbinnen.
- Ontbreekt een skill hierboven, voer dan `scripts/install-design-plugins.sh` uit in de hoofdmap van het project. Lukt dat niet, ga verder met wat er wel is en meld het.

## 2. Volgorde

1. **Lees** de bestaande code, tokens en componenten. Maak een git-branch voordat je iets wijzigt.
2. **Leg vast wat werkt.** Bij bestaande schermen: test de belangrijkste handelingen vooraf, zodat je na afloop hetzelfde kunt draaien.
3. **Bepaal de richting** in vijf regels: product, karakter, wereld, rijke momenten, herkenbaar detail. "Modern", "clean" en "premium" zijn geen richting. Vraagt een skill om goedkeuring terwijl de gebruiker om zelfstandig werken vroeg, kies dan zelf en meld de keuze.
4. **Bouw**, met tokens voor alle kleuren en lettertypen.
5. **Controleer** met de lijst onder 4.

## 3. Niet doen

- Paars-blauwe verlopen, verlooptekst, gloed, glaspanelen, emoji als icoon, kapitaallabels met spatiëring, kaarten in kaarten, alles rond, grote zachte schaduwen.
- Verzonnen cijfers, klantlogo's, reviews of "Meest gekozen". Vraag om echte gegevens of laat ze weg.
- `transition: all`, animatie van `width`/`height`/`top`/`left`, beweging zonder functie.
- Een nieuwe afhankelijkheid als de bestaande stack het al kan.

## 4. Klaar betekent

- [ ] Werkt op 390, 768, 1280 en 1920 px, zonder horizontaal scrollen. Raakvlakken minstens 44 px op mobiel.
- [ ] Tekstcontrast minstens 4,5:1. Alles met toetsenbord bedienbaar, focus zichtbaar, formulieren met labels, dialogen sluiten met Escape.
- [ ] Licht en donker waar passend; `prefers-reduced-motion` gerespecteerd.
- [ ] Lege, ladende, fout- en uitgeschakelde toestanden bestaan.
- [ ] Geen layoutsprongen; lettertypen lokaal gehost (sneller, en geen bezoekersgegevens naar derden).
- [ ] Alle bestaande functies, id's, links, API-koppelingen en gegevens werken nog. Dezelfde test als vooraf slaagt.
- [ ] Je hebt het resultaat in een echte browser bekeken, niet alleen de code gelezen.

## 5. Veiligheid

- API-sleutels nooit in code, `.mcp.json`, `CLAUDE.md` of git. Gebruik omgevingsvariabelen of de geheimenopslag van de omgeving.
- 21st.dev kan ook publiceren (`21st-registry`, `21st-design-sync`). Alleen doen als de gebruiker daar uitdrukkelijk om vraagt.
- Stuur geen klant- of personeelsgegevens naar 21st.dev of een beeldgenerator. Zoek op algemene termen.
- Code van 21st.dev is van derden: lees haar voordat je haar gebruikt en pas haar aan op de tokens van het project.
- Portalen: controleer rechten op de server. Verbergen in de interface is geen beveiliging.
