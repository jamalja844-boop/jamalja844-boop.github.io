---
name: api-integratie
description: "Ontwerp, bouw en test koppelingen met externe APIs en webhooks, veilig en betrouwbaar. Gebruik bij: koppel mijn software aan, API-fout oplossen, webhook ontvangen, gegevens synchroniseren. Voor het bouwen van een MCP-server: volg daarnaast de officiele Skill mcp-builder."
---

# API-integraties en MCP-ontwikkeling

## Eerst uitzoeken
1. Lees de actuele officiele documentatie: authenticatie, limieten, foutcodes, paginering, versie en testomgeving. Bouw niet op geheugen.
2. Bekijk hoe het project nu API's aanroept en sluit daarop aan.
3. Leg vast welk systeem leidend is per gegeven. Dat voorkomt sync-conflicten.

## Bouwen
- **Sleutels** alleen in omgevingsvariabelen of een geheimenkluis, uitsluitend op de server. Nooit in browsercode, app-code, Git of logboeken.
- **Validatie** van alle invoer en van elk antwoord van de API.
- **Tijdslimiet** op elk verzoek. Herhaal alleen bij netwerkfouten, 429 en 5xx, met oplopende wachttijd en respect voor `Retry-After`.
- **Dubbel uitvoeren voorkomen**: gebruik een idempotency-sleutel of controleer op bestaand extern ID.
- **Webhooks**: controleer de handtekening op de ruwe inhoud, antwoord snel met 2xx, verwerk daarna en negeer dubbele gebeurtenissen.
- **Logboek**: tijd, actie, status en kenmerk. Geen tokens of persoonsgegevens.
- **Rechten**: vraag de kleinst mogelijke scope.

## Testen
1. Gebruik de testomgeving of nagebootste antwoorden; geen echte berichten, betalingen of klantdata.
2. Test minimaal: geslaagd, ongeldige invoer, verlopen token, 429, time-out, dubbel verzoek en leeg resultaat.
3. Controleer dat er geen geheimen in Git staan voordat je commit.

## MCP-servers
Volg `mcp-builder` voor de opzet. Weinig, duidelijk benoemde tools; markeer lezen en wijzigen apart; geef bruikbare foutmeldingen. Test met `npx @modelcontextprotocol/inspector` en registreer daarna met `claude mcp add -s user`.

## Resultaat
Werkende code met tests, benodigde omgevingsvariabelen (alleen namen) en uitleg hoe je de koppeling uitzet.

## Voorbeelden
- "Koppel mijn urenregistratie aan ons boekhoudpakket."
- "Deze webhook komt dubbel binnen, los het op."
