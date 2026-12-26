# Claude Code op Windows: vijf connectors en twintig Skills

Dit pakket installeert Perplexity, Firecrawl, Playwright, PostHog en Composio voor je Windows-account, zodat ze in al je Claude Code-projecten werken. Daarnaast plaatst het achttien Skills voor Clean Schoonmaakbedrijf en twee officiële Skills van Anthropic.

## Installeren
1. Sluit Claude Code.
2. Pak het ZIP-bestand volledig uit.
3. Dubbelklik op **INSTALLEREN.cmd**. Vraagt Windows om bevestiging omdat het bestand van internet komt, controleer dan of je het pakket zelf hebt gedownload en ga verder.
4. Meld je aan bij de diensten als het programma daarom vraagt. Je browser opent vanzelf.
5. Bekijk het rapport dat na afloop opent.

Je kunt INSTALLEREN.cmd altijd opnieuw starten. Wat al goed staat, wordt overgeslagen.
**CONTROLEREN.cmd** controleert alles zonder iets te wijzigen.

## Aanmelden
| Dienst | Wijze | Later aanmelden (in een terminal) |
|---|---|---|
| Perplexity | OAuth, API-organisatie met betaalmethode of tegoed nodig | `claude mcp login perplexity` |
| Firecrawl | OAuth, gratis plan | `claude mcp login firecrawl` |
| PostHog | OAuth, gratis plan, kies de EU-regio | `claude mcp login plugin:posthog:posthog` |
| Composio | OAuth, daarna per app toestemming | `claude mcp login composio` |
| Playwright | Niet nodig | |

Er staan geen sleutels of wachtwoorden in dit pakket. Claude Code bewaart de aanmelding zelf.

## Wat het programma doet
1. Controleert Windows, PowerShell, Node.js, npm, Git, Python en Claude Code.
2. Maakt een back-up in `%USERPROFILE%\.claude-backups\[datum-tijd]`. Lukt dat niet, dan stopt het zonder iets te wijzigen.
3. Installeert alleen ontbrekende programma's, via winget van Microsoft.
4. Plaatst connectors en Skills. Bestaande connectors, Skills en eigen aanpassingen blijven behouden.
5. Test alles en maakt een rapport in `%USERPROFILE%\.claude\clean-setup\rapport.html`.

Er wordt niets verstuurd, geen abonnement afgesloten en niets aan je website gewijzigd.

## Opties
Voeg ze toe achter `INSTALLEREN.cmd` in een terminal: `-ZonderLogin`, `-ZonderFunctietest`, `-ZonderPython` (slaat de Python-testbrowser over), `-ZonderAfhankelijkheden`.

## Verwijderen of terugzetten
```text
claude mcp remove --scope user perplexity
claude mcp remove --scope user firecrawl
claude mcp remove --scope user composio
claude plugin uninstall playwright@claude-plugins-official
claude plugin uninstall posthog@claude-plugins-official
claude plugin uninstall feature-dev@claude-plugins-official
```
Een Skill verwijder je door de map in `%USERPROFILE%\.claude\skills` te verwijderen. De oude instellingen staan in de back-up.

## Officiële bronnen
[Perplexity](https://docs.perplexity.ai/docs/getting-started/integrations/mcp-server), [Firecrawl](https://github.com/firecrawl/firecrawl-mcp-server), [Playwright](https://github.com/microsoft/playwright-mcp), [PostHog](https://posthog.com/docs/model-context-protocol), [Composio](https://docs.composio.dev), [Anthropic Skills](https://github.com/anthropics/skills), [Anthropic plugins](https://github.com/anthropics/claude-plugins-official)
