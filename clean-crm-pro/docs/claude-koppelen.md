# Claude koppelen aan CLEAN CRM PRO

Met deze koppeling werkt u vanuit de Claude-app of Claude Code met uw eigen CRM. U gebruikt daarvoor uw eigen Claude-abonnement. Een API-sleutel is niet nodig.

## Wat u nodig heeft

- Het CRM staat via https op internet, met een geldig certificaat. Een intern adres of localhost werkt alleen met Claude Code op dezelfde computer.
- `APP_URL` in `/opt/cleancrm/.env` is precies het adres dat u in de browser gebruikt, bijvoorbeeld `https://crm.cleanschoonmaakbedrijf.nl`.
- Een rol die met CLEAN AI mag werken: beheerder, manager, verkoper of planner.
- Staat er een firewall of blokkade per land voor uw server? Laat dan de adressen van Anthropic door: `160.79.104.0/21` en `153.61.208.0/20`.

## Koppelen met de Claude-app

1. Open in het CRM Instellingen, Claude koppelen, en kopieer het adres. Dat is uw webadres met `/mcp` erachter.
2. Open op een computer https://claude.ai/customize/connectors.
3. Kies "Add", dan "Add custom connector", en plak het adres. Bij "Sign-in method" kiest u "OAuth".
4. Kies "Connect". Log in met uw CRM-account en kies Toestaan.
5. Zet de koppeling in een gesprek aan met de plusknop, bij "Connectors".

Bij een Team- of Enterprise-abonnement voegt de eigenaar het adres eerst toe bij Organization settings, Connectors. Daarna koppelt iedereen met zijn eigen CRM-account.

De koppeling hoort bij uw Claude-account en is daarna ook in de telefoon-app te gebruiken. Toevoegen doet u op een computer.

## Koppelen met Claude Code

```
claude mcp add --transport http --scope user clean-crm https://UW-ADRES/mcp
```

Start daarna Claude Code, typ `/mcp`, kies clean-crm en log in. Heeft u de koppeling al in uw Claude-account staan, dan ziet Claude Code hem vanzelf als u met datzelfde account bent ingelogd.

## Wat Claude mag

| Wel | Niet |
| --- | --- |
| Lezen wat u zelf ook mag zien | Goedkeuren |
| Voorstellen klaarzetten: offerte, taak, afspraak, lead, notitie, e-mail | E-mails of offertes versturen |
| Concepten maken: campagne, advertenties, landingspagina, video, berichten | Publiceren of budget uitgeven |
| Zien of een voorstel is goedgekeurd | Verwijderen, betalen, instellingen, sleutels, back-ups |

De server dwingt dit af met een vaste lijst van toegestane adressen. Een nieuw onderdeel van het CRM is voor Claude dicht totdat het bewust wordt opengezet.

Lonen en winst per klant staan uit. U zet ze per koppeling aan bij Instellingen, Claude koppelen. Dat kan alleen als u ze zelf mag zien.

## Goedkeuren

Alles wat Claude klaarzet, staat in het menu bij "Wacht op goedkeuring". Claude geeft de link ook in het gesprek.

Het CRM kan niet nagaan of een bedrag of aantal uren echt van u komt. Daarom staat erbij: "Opgegeven via Claude, controleer dit". Een getal dat al in het CRM staat, zoals het vaste aantal uren van een klant, krijgt die melding niet.

Een voorstel vervalt na 30 dagen. Afgehandelde voorstellen worden na 90 dagen opgeruimd.

## Stoppen

- Eén koppeling: Instellingen, Claude koppelen, Intrekken. Dat werkt direct.
- Alles tegelijk: zet op dezelfde pagina "Koppelen met Claude toestaan" uit.
- Bij een nieuw wachtwoord, een andere rol of een geblokkeerd account stoppen de koppelingen van die gebruiker vanzelf.
- Na het terugzetten van een back-up moet iedereen opnieuw koppelen.

Elke opdracht van Claude staat in het logboek, ook als hij is geweigerd.

## Privacy

Wat Claude opvraagt, gaat naar Anthropic en valt onder het Claude-abonnement van de gebruiker. Dat kunnen persoonsgegevens van klanten zijn. Een persoonlijk abonnement (Free, Pro of Max) heeft geen verwerkersovereenkomst. Voor klantgegevens is een zakelijk abonnement (Team of Enterprise) geschikter. Neem dit op in uw verwerkingsregister.

## Het CRM zelf via uw abonnement laten werken

Dit is niet gebouwd. CLEAN AI in het CRM gebruikt een API-sleutel, een lokaal model of de ingebouwde opdrachten.

Volgens de voorwaarden van Anthropic (gelezen op 29 december 2026) mag een eigen toepassing geen verzoeken laten lopen via de inlog van een persoonlijk abonnement. Toegang door een programma mag alleen met een API-sleutel of als Anthropic het uitdrukkelijk toestaat. Zo'n toestemming voor een CRM hebben wij niet gevonden. De koppeling op deze pagina is wel toegestaan: daarbij werkt u in de eigen apps van Anthropic, en is het CRM alleen een bron die u toevoegt.

Bronnen: https://code.claude.com/docs/en/legal-and-compliance, https://www.anthropic.com/legal/consumer-terms en https://www.anthropic.com/legal/aup.

## Lukt het niet?

| Melding | Oplossing |
| --- | --- |
| Claude kan de server niet bereiken | Open `https://UW-ADRES/.well-known/oauth-protected-resource/mcp` op uw telefoon, zonder wifi. Ziet u geen tekst met uw adres, dan klopt de DNS, het certificaat of de firewall niet. |
| "Het terugkeeradres hoort niet bij Claude" | De koppeling is niet vanuit Claude gestart. Begin opnieuw in de Claude-app. |
| "De server kon de gegevens van Claude niet ophalen" | De server kan claude.ai niet bereiken. Controleer het uitgaande internetverkeer. |
| "Zet eerst tweestapsverificatie aan" | Uw beheerder heeft dit verplicht. Stel het in bij Mijn account en koppel opnieuw. |
| Claude vraagt steeds om in te loggen | Controleer of `APP_URL` precies gelijk is aan het adres in Claude. |
