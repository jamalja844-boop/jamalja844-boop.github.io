# Claude of ChatGPT koppelen aan CLEAN CRM PRO

Met deze koppeling werkt u vanuit Claude, ChatGPT, Claude Code of Codex met uw eigen CRM. U gebruikt daarvoor uw eigen abonnement. Een API-sleutel is niet nodig. Alle apps gebruiken dezelfde server, met dezelfde functies, rechten en goedkeuring.

## Wat u nodig heeft

- Het CRM staat via https op internet, met een geldig certificaat. Een intern adres of localhost werkt alleen met Claude Code of Codex op dezelfde computer.
- `APP_URL` in `/opt/cleancrm/.env` is precies het adres dat u in de browser gebruikt, bijvoorbeeld `https://crm.cleanschoonmaakbedrijf.nl`.
- Een rol die met CLEAN AI mag werken: beheerder, manager, verkoper of planner.
- De server mag zelf claude.ai en chatgpt.com bereiken. Dat is nodig om te controleren wie zich aanmeldt.
- Staat er een firewall of blokkade per land voor uw server? Laat dan de adressen van Anthropic door: `160.79.104.0/21` en `153.61.208.0/20`. OpenAI heeft eigen adressen; zie hun documentatie.

Het adres om te koppelen staat in het CRM bij Instellingen, AI koppelen. Dat is uw webadres met `/mcp` erachter.

## Claude

1. Open op een computer https://claude.ai/customize/connectors.
2. Kies "Add", dan "Add custom connector", en plak het adres. Bij "Sign-in method" kiest u "OAuth".
3. Kies "Connect". Log in met uw CRM-account en kies Toestaan.
4. Zet de koppeling in een gesprek aan met de plusknop, bij "Connectors".

De koppeling hoort bij uw Claude-account en is daarna ook in de telefoon-app te gebruiken. Bij een Team- of Enterprise-abonnement voegt de eigenaar het adres eerst toe bij Organization settings, Connectors.

## ChatGPT

1. Open op een computer https://chatgpt.com en ga naar "Plugins".
2. Kies de plusknop en dan "Add custom MCP server". Vul een naam in, plak het adres en kies "OAuth".
3. Bevestig de waarschuwing en maak de koppeling aan. Log in met uw CRM-account en kies Toestaan.
4. Kies CLEAN CRM PRO in een gesprek.

OpenAI biedt eigen koppelingen aan bij ChatGPT Business, Enterprise en Edu. Koppelen kan alleen via de website. ChatGPT vraagt standaard om bevestiging bij functies die iets klaarzetten; dat is naast de goedkeuring in het CRM.

## Claude Code en Codex

```
claude mcp add --transport http --scope user clean-crm https://UW-ADRES/mcp
codex mcp add clean-crm --url https://UW-ADRES/mcp
```

In Claude Code typt u daarna `/mcp`, kiest u clean-crm en logt u in. Opent Codex geen inlogscherm, voer dan `codex mcp login clean-crm` uit.

## Wat een AI-app mag

| Wel | Niet |
| --- | --- |
| Lezen wat u zelf ook mag zien | Goedkeuren |
| Voorstellen klaarzetten: offerte, taak, afspraak, lead, notitie, e-mail | E-mails of offertes versturen |
| Concepten maken: campagne, advertenties, landingspagina, video, berichten | Publiceren, budget uitgeven of een campagne starten |
| Een factuur als concept klaarzetten en het voorbeeld tonen | Een factuur definitief maken, versturen, crediteren of een betaling boeken |
| Beeld in de beeldbank zetten en kiezen | Gebruiksrechten of toestemming van mensen bevestigen |
| Een betaalde foto, video of stem voorstellen, met de prijs erbij | Kosten maken |
| Zien of een voorstel is goedgekeurd | Verwijderen, betalen, instellingen, sleutels, back-ups |

De server dwingt dit af met een vaste lijst van toegestane adressen. Een nieuw onderdeel van het CRM is dicht totdat het bewust wordt opengezet.

Lonen en winst per klant staan uit. U zet ze per koppeling aan bij Instellingen, AI koppelen. Dat kan alleen als u ze zelf mag zien.

## Goedkeuren

Alles wat wordt klaargezet, staat in het menu bij "Wacht op goedkeuring", met de naam van de app erbij. De app geeft de link ook in het gesprek.

Het CRM kan niet nagaan of een bedrag of aantal uren echt van u komt. Daarom staat erbij: "Opgegeven via Claude, controleer dit", of de naam van de andere app. Een getal dat al in het CRM staat, zoals het vaste aantal uren van een klant, krijgt die melding niet.

Een voorstel vervalt na 30 dagen. Afgehandelde voorstellen worden na 90 dagen opgeruimd.

## Foto's, video's en sociale media

U kunt bijvoorbeeld zeggen: "Maak een video van 15 seconden over glasbewassing in Utrecht en zet hem klaar voor Instagram en Facebook." De app regelt dan alles tot aan uw akkoord.

**Beeld toevoegen.** De app zoekt eerst in uw eigen beeldbank. Nieuw beeld komt binnen via een openbare https-link of via een uploadlink. Een uploadlink werkt één keer en is 10 minuten geldig. Via een link mag een bestand hoogstens 100 MB zijn, via een uploadlink samen 50 MB. Het CRM controleert het echte bestandstype. SVG en webpagina's worden geweigerd.

**Rechten.** Een app kan alleen melden dat beeld met AI is gemaakt. Dat het uw eigen materiaal is, of dat u een licentie heeft, bevestigt u zelf in de beeldbank. U geeft daar ook aan of er herkenbare mensen op staan. Zonder bevestiging komt beeld nergens in, en zonder toestemming gaat een foto met mensen niet naar een AI-dienst.

**Kosten.** AI-foto's, bewegend beeld en een ElevenLabs-stem kosten geld bij de dienst die u koppelt. De app maakt daarvan een voorstel met de prijs. Pas als u in het CRM op "Akkoord" drukt, wordt er besteld. Alles telt mee in één maandlimiet, die u instelt bij Instellingen, Videostudio. De montage van een video doet uw eigen server, zonder kosten.

**Een bericht goedkeuren.** U krijgt een melding op uw telefoon met Goedkeuren, Aanpassen en Weigeren. Goedkeuren opent eerst het voorbeeld in de app, zodat er nooit iets online gaat vanaf een vergrendeld scherm. Bij Weigeren kunt u een reden geven; de app kan daarmee een nieuwe versie maken. Verandert een bericht na uw akkoord, dan vervalt dat akkoord.

**Onzekere plaatsing.** Is niet duidelijk of een kanaal het bericht heeft geplaatst, dan probeert het CRM het niet opnieuw. U krijgt daar een melding van, zodat er geen dubbele berichten ontstaan.

### Automatisch plaatsen

Dit staat standaard uit. Alleen de beheerder zet het aan, bij Social media, Kanalen. Een AI-app kan dat niet.

- U kiest per kanaal, met een maximum per dag en vaste tijden.
- U krijgt altijd minstens 30 minuten vooraf een melding en kunt het bericht tegenhouden.
- Het geldt alleen voor gewone berichten waarbij elke controle slaagt en de beeldrechten bekend zijn. Eén aandachtspunt, zoals een getal dat niet in uw bedrijfsprofiel staat, is genoeg om op uw akkoord te wachten.
- De noodstop zet alles uit en haalt ingeplande berichten terug.
- Advertenties, budgetten en campagnes vallen hier nooit onder. Die vragen altijd uw goedkeuring.

### Eerlijke reclame

Het CRM houdt tegen dat AI-beeld wordt getoond als echt voor-en-na-resultaat, echte medewerker of echt project. Een nagemaakte stem van een echt persoon werkt pas als de toestemming is vastgelegd. Kanalen die een AI-label ondersteunen, krijgen dat label mee.

## Stoppen

- Eén koppeling: Instellingen, AI koppelen, Intrekken. Dat werkt direct.
- Alles tegelijk: zet op dezelfde pagina "Koppelen met Claude en ChatGPT toestaan" uit.
- Bij een nieuw wachtwoord, een andere rol of een geblokkeerd account stoppen de koppelingen van die gebruiker vanzelf.
- Na het terugzetten van een back-up moet iedereen opnieuw koppelen.

Elke opdracht staat in het logboek, ook als hij is geweigerd.

## Privacy

Wat Claude opvraagt, gaat naar Anthropic. Wat ChatGPT of Codex opvraagt, gaat naar OpenAI. Dat kunnen persoonsgegevens van klanten zijn. Een persoonlijk abonnement heeft geen verwerkersovereenkomst. Voor klantgegevens is een zakelijk abonnement geschikter. Neem dit op in uw verwerkingsregister.

## Het CRM zelf via uw Claude-abonnement laten werken

Dit is niet gebouwd. CLEAN AI in het CRM gebruikt een API-sleutel, een lokaal model of de ingebouwde opdrachten.

Volgens de voorwaarden van Anthropic (gelezen op 29 december 2026) mag een eigen toepassing geen verzoeken laten lopen via de inlog van een persoonlijk abonnement. Toegang door een programma mag alleen met een API-sleutel of als Anthropic het uitdrukkelijk toestaat. Zo'n toestemming voor een CRM hebben wij niet gevonden. De koppeling op deze pagina is wel toegestaan: daarbij werkt u in de eigen apps van Anthropic, en is het CRM alleen een bron die u toevoegt.

Bronnen: https://code.claude.com/docs/en/legal-and-compliance, https://www.anthropic.com/legal/consumer-terms en https://www.anthropic.com/legal/aup.

## Lukt het niet?

| Melding | Oplossing |
| --- | --- |
| De app kan de server niet bereiken | Open `https://UW-ADRES/.well-known/oauth-protected-resource/mcp` op uw telefoon, zonder wifi. Ziet u geen tekst met uw adres, dan klopt de DNS, het certificaat of de firewall niet. |
| "Het terugkeeradres hoort niet bij Claude of ChatGPT" | De koppeling is niet vanuit de app gestart. Begin opnieuw in Claude of ChatGPT. |
| "De server kon de gegevens niet ophalen" | De server kan claude.ai of chatgpt.com niet bereiken. Controleer het uitgaande internetverkeer. |
| "Zet eerst tweestapsverificatie aan" | Uw beheerder heeft dit verplicht. Stel het in bij Mijn account en koppel opnieuw. |
| De app vraagt steeds om in te loggen | Controleer of `APP_URL` precies gelijk is aan het adres dat u heeft gekoppeld. |
