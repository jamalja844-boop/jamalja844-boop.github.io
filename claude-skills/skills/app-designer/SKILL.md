---
name: app-designer
description: Ontwerpt en verbetert mobiele apps en web-apps (iOS, Android, React Native/Expo, Flutter, SwiftUI, Jetpack Compose, PWA) - schermflows, navigatiepatronen per platform, native-gevoel in plaats van "website in een telefoon", design tokens, toegankelijkheid (Dynamic Type, schermlezers, tikdoelen), dark mode en safe areas - en laat het resultaat controleren met Unslop Anything (platform mobile) en ui-review. Gebruik bij "ontwerp een app", "maak mijn app mooier/native", app-schermen, onboarding, of review van een bestaande app. Use for mobile app and web-app UI/UX design and review.
---

# App-designer (workflow)

## Stappen
1. **Scope**: platform(s) (iOS, Android, beide, PWA), framework (React Native/Expo, Flutter, SwiftUI, Compose, web), doelgroep, kernflows (max. 3–5), merk.
2. **Flows en schermen**: schets de flow (bijv. onboarding → home → detail → actie → bevestiging). Eén primaire actie per scherm.
3. **Platformconventies** (de officiële skill `unslop-anything` heeft stijlen `ios-native`, `material-you`, `monochrome`, `editorial`):
   | | iOS (HIG) | Android (Material 3) |
   |---|---|---|
   | Navigatie | tab bar onder, large titles, swipe-back | navigation bar/rail, top app bar, systeem-terug |
   | Tikdoel | ≥ 44×44 pt | ≥ 48×48 dp |
   | Tekst | Dynamic Type (SF) | schaalbare `sp`, Roboto/merkfont |
   | Overig | safe areas, sheets | edge-to-edge, FAB alleen voor dé hoofdactie |
4. **Tokens**: kleur (licht + donker), typeschaal, spacing (4/8-grid), radius, elevation — via `website-designer` (`contrast.mjs`: alle tekst AA).
5. **Bouwen**: in het framework van het project. Web/PWA: `component-library` (Radix/shadcn). React Native/Expo: native componenten, `react-native-safe-area-context`. Geen webpatronen (hover, kleine links) in native apps.
6. **Review**:
   - `node ~/.claude/skills/unslop-anything/scripts/detect.js <src> --platform mobile` (SwiftUI, Compose, React Native, Flutter, …).
   - Web/PWA en Expo-web: `node ~/.claude/skills/ui-review/scripts/review.mjs --url http://localhost:8081 --src . --platform mobile`.
   - Native: screenshots uit simulator/emulator (de gebruiker levert ze aan of draait ze lokaal) en bekijk ze met de Read-tool tegen de checklist hieronder.

## Checklist
Eén duidelijke primaire actie per scherm · lege, laad- en foutstatussen ontworpen · tikdoelen ≥ 44 pt/48 dp · geen tekst < 12 pt ·
contrast AA in licht én donker · safe areas/notch · Dynamic Type tot 200 % zonder afsnijden · schermlezer-labels · animaties ≤ 300 ms en `reduce motion` gerespecteerd ·
platformeigen navigatie en terug-gedrag · formulieren met juiste toetsenbordtypes en autofill.

## Voorbeelden
- "Mijn Expo-app ziet eruit als een website" → `detect.js app --platform mobile` → unslop-anything `treat` met stijl `ios-native`/`material-you` → opnieuw scannen.
- "Ontwerp een boekingsapp" → flows → tokens → schermen in React Native → screenshots → review.
- "PWA voor mijn klanten" → Vite/React + component-library, manifest + service worker, ui-review op mobiel.

## Installatievereisten
Node.js ≥ 20; skills `unslop-anything`, `ui-review`, `website-designer`, `component-library`. Native builds (Xcode/Android Studio) draaien op de computer van de gebruiker, niet in deze skill.

## Foutdetectie
- Unslop meldt `website-in-a-phone`-patronen → vervang door native navigatie/componenten.
- Contrast faalt in dark mode → aparte tokens voor donker, niet automatisch inverteren.
- Tekst wordt afgesneden bij grote lettergrootte → flexibele hoogte, `numberOfLines` alleen waar bewust.

## Testprocedure
`bash ~/.claude/skills/app-designer/tests/test.sh`: scant een bewust "web-achtige" React Native-voorbeeldcode met Unslop (platform mobile; moet bevindingen geven) en controleert dat de skill-verwijzingen bestaan.

## Beveiliging
Geen echte gebruikersgegevens in mock-ups; API-sleutels niet in de app-bundel (gebruik een backend); geen tracking-SDK's zonder toestemming van de gebruiker en privacyverklaring. Niets naar App Store/Play Store publiceren zonder expliciete toestemming.

## Onderhoud & updates
Unslop Anything via `skill-manager`. Documentatie: Apple Human Interface Guidelines (developer.apple.com/design/human-interface-guidelines), Material Design 3 (m3.material.io), Expo (docs.expo.dev), React Native (reactnative.dev), Flutter (docs.flutter.dev), WCAG 2.1.
