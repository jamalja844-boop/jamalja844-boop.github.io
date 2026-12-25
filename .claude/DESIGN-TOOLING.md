# Ontwerptools in Claude Code

Stand: 25 december 2026.

## Geïnstalleerd

| Tool | Soort | Versie | Officiële bron | Rol |
|---|---|---|---|---|
| Unslop (@heydamir) | plugin met skill | commit `7b01aa9` (geen versienummer) | https://github.com/heydamir/unslop | landingspagina's en sites zonder AI-uitstraling |
| Hallmark | plugin met skill en controlescript | 2.0.0 | https://github.com/Nutlope/hallmark | eigen stijl, controle met `sloplint` |
| Frontend Design | skill | gelijk aan `anthropics/skills` `719bc4d` | https://github.com/anthropics/skills | dashboards en bedrijfssoftware |
| Emil Kowalski Skills | plugin met skills | 1.0.0 | https://github.com/emilkowalski/skills | animatie en interactie |
| 21st.dev | plugin met skills en MCP-server | 1.2.0 | https://github.com/21st-dev/magic-mcp | componenten zoeken |
| premium-design | eigen skill | in deze repository | `.claude/skills/premium-design` | kiest automatisch welke tool geldt |

`@21st-dev/magic` is door de maker vervangen door de 21st-MCP en `@21st-dev/cli` (2.0.5). Daarom is het oude pakket niet geïnstalleerd.

## Configuratie

- `.claude/settings.json`: plugins en hun bronnen.
- `.claude/skills/premium-design/`: de verdeling, plus `scripts/install-design-plugins.sh`.
- `CLAUDE.md`: projectregels. `DESIGN.md`: ontwerpregels van Loopwave.

De cloudomgeving installeert de plugins met een setupscript in elke nieuwe container. Op een nieuwe computer eenmalig: `bash .claude/skills/premium-design/scripts/install-design-plugins.sh user`

## 21st.dev verbinden

Op je eigen computer: open Claude Code, typ `/mcp`, kies 21st en log in. In de cloudomgeving is `21st.dev` toegestaan. Maak een sleutel op https://21st.dev/settings/api-keys en bewaar die bij de netwerkgeheimen van de omgeving (host `21st.dev`, header `x-api-key`). Zet de sleutel nooit in deze repository; die is openbaar.

## Testresultaten

| Test | Uitkomst |
|---|---|
| Installatie in leeg project en in schone thuismap | 5 van 5 plugins |
| Automatisch kiezen: website, CRM, mobiele app, vraag zonder interface | elke keer de juiste skill, bij de laatste terecht geen |
| Unslop, eigen tests | 31 geslaagd; de videotest `story` haalde de tijdslimiet van 100 s niet |
| 21st-CLI `check` | werkt |
| 21st-MCP | server bereikbaar vanuit de cloudomgeving; aanmelding ontbreekt nog (antwoord 401) |
| Dashboard van begin tot eind, licht en donker | 25 van 25, gelijk aan de oude versie |
| Contrast, focus, labels, minder beweging | geen fouten in beide thema's |
| Studio: scènes, afspelen, video exporteren | geslaagd |
| WordPress-weergave: alle links vervangen | geslaagd |

Hallmark `sloplint`, aantal FAIL voor en na: `stream.html` 71 naar 1, `app.html` 36 naar 1, `studio.html` 18 naar 11. Op de landingspagina en het dashboard is de laatste melding het ontbrekende Hallmark-stempel; dat hoort er niet, want die pagina's zijn niet met Hallmark gebouwd.
