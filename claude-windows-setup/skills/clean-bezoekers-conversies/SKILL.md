---
name: clean-bezoekers-conversies
description: "Analyseer bezoekers, offerteaanvragen en telefoontjes van de website van Clean Schoonmaakbedrijf en bereid de PostHog-koppeling voor met toestemming via Complianz. Gebruik bij: hoeveel aanvragen kreeg ik, waar haken bezoekers af in de offertewizard, koppel PostHog aan mijn website."
---

# Bezoekers en conversies van Clean

Lees eerst de feiten en vaste regels in `${CLAUDE_SKILL_DIR}/../clean-website-controle/references/bedrijf-en-website.md`.

## Stap 1: is PostHog gekoppeld?
Controleer via de PostHog-tool `exec` of er recente `$pageview`-gebeurtenissen zijn van cleanschoonmaakbedrijf.nl. Zo niet, meld dat PostHog nog geen gegevens heeft en gebruik voorlopig Google Analytics als die connector beschikbaar is. Verzin geen cijfers.

## Stap 2: koppeling voorbereiden (alleen na akkoord uitvoeren)
1. Account in de EU-regio (eu.posthog.com). Gratis tegoed volstaat normaal voor deze site; voeg geen betaalgegevens toe zonder akkoord.
2. Plaats de officiele snippet via een code-plugin of Google Tag Manager, met `api_host: 'https://eu.i.posthog.com'`.
3. Laad PostHog pas na toestemming voor statistieken in Complianz. Voeg PostHog toe aan cookiebeleid en privacybeleid.
4. Maskeer alle invoervelden in sessieopnames (`session_recording: { maskAllInputs: true }`) of zet opnames uit.
5. Doe dit eerst op staging en test met `website-testen` en `clean-offerteformulier-test`.

## Stap 3: metingen
| Gebeurtenis | Moment |
|---|---|
| `offerte_stap` met `stap` 1-5 | bezoeker komt in een volgende wizardstap |
| `offerte_verzonden` | bevestiging na geslaagde verzending; de site zet al `offerte_aanvraag` in de dataLayer |
| `telefoon_klik`, `whatsapp_klik`, `email_klik` | klik op contactlink |

Stuur nooit naam, e-mail, telefoon, adres of vrije tekst mee.

## Stap 4: analyse
1. Trechter: landingspagina, offertepagina, stap 1 tot en met 5, verzonden.
2. Splits op apparaat, bron en landingspagina.
3. Vergelijk met de vorige gelijke periode en noem aantallen.
4. Vergelijk verzonden aanvragen met het aantal inzendingen in WPForms.
5. Geef verbeteringen met de Skill `conversie-optimalisatie`.

## Voorbeelden
- "Hoeveel offerteaanvragen kwamen er vorige maand binnen en via welke bron?"
- "Bereid de PostHog-koppeling voor mijn website voor."
