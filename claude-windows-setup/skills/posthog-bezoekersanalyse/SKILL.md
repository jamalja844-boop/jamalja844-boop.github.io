---
name: posthog-bezoekersanalyse
description: "Analyseer websitebezoek, trechters, gebeurtenissen en sessies met de PostHog MCP-server. Gebruik bij: hoeveel bezoekers, waar haken mensen af, welke bron levert aanvragen, maak een dashboard in PostHog. Vereist een site die gegevens naar PostHog stuurt."
---

# Bezoekersanalyse met PostHog

## Voorwaarden
- Plugin `posthog` is ingeschakeld en ingelogd: `claude mcp login plugin:posthog:posthog`, of `/mcp` en dan Authenticate.
- De website stuurt gebeurtenissen naar PostHog. Controleer dit altijd eerst; zonder gegevens is er niets te analyseren.

## Zo werkt de tool
De plugin heeft een tool `exec` met een opdracht per aanroep:
```text
search <woord>                    zoek een tool
info <toolnaam>                   bekijk de invoer (een keer per tool)
call <toolnaam> {"veld":"waarde"} voer uit
```
Raad geen veldnamen; gebruik eerst `info`.

## Werkwijze
1. Bepaal het project en de regio. Kies bij aanmaken van een nieuw account EU, vanwege de AVG.
2. Controleer of er recente gebeurtenissen zijn, zoals `$pageview`, en vanaf welke datum.
3. Formuleer de vraag als meting: aantal, trechter, bron, apparaat of pagina, met een vaste periode.
4. Vergelijk met de vorige periode en noem de absolute aantallen naast percentages.
5. Sluit eigen verkeer en testverkeer uit.

## Voorzichtig met conclusies
- Onder ongeveer 100 bezoekers per groep is een verschil in percentage geen bewijs.
- Bezoekers die cookies weigeren ontbreken. Vergelijk nooit rechtstreeks met Google Analytics.

## Grenzen
- Lezen mag. Vraag toestemming voor aanmaken, wijzigen of verwijderen van feature flags, experimenten, dashboards of enquetes.
- Toon geen e-mailadressen, IP-adressen of namen van bezoekers.
- Sommige AI-tools in PostHog kunnen apart kosten geven. Meld dat vooraf.

## Voorbeelden
- "Toon het aantal bezoekers per week en de vijf best bezochte pagina's."
- "Maak een trechter van homepage naar offertepagina naar verzonden aanvraag."
