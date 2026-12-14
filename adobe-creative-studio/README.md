# Adobe AI Creative Studio: installatiepakket

Koppelt **Adobe Photoshop, Premiere Pro en After Effects** via MCP aan **Claude Code** en **OpenAI Codex**, met 10 Agent Skills en de huisstijl van Clean Schoonmaakbedrijf B.V.

| Server | Bron | Versie (gecontroleerd) |
|---|---|---|
| photoshop | npm `@alisaitteke/photoshop-mcp` (github.com/alisaitteke/photoshop-mcp) | 1.7.38 |
| premiere-pro | github.com/hetpatel-11/Adobe_Premiere_Pro_MCP | 1.2.11 @ `b644313` |
| after-effects | github.com/Dakkshin/after-effects-mcp (**niet** het npm-pakket met die naam) | 1.0.0 @ `88d5fbf` |

## Installeren op je eigen computer
**macOS** (Terminal):
```bash
git clone -b claude/relaxed-shannon-ufglrb https://github.com/jamalja844-boop/jamalja844-boop.github.io.git ~/adobe-studio-kit
bash ~/adobe-studio-kit/adobe-creative-studio/install-macos.sh
```
**Windows** (PowerShell):
```powershell
git clone -b claude/relaxed-shannon-ufglrb https://github.com/jamalja844-boop/jamalja844-boop.github.io.git $HOME\adobe-studio-kit
powershell -NoProfile -ExecutionPolicy Bypass -File $HOME\adobe-studio-kit\adobe-creative-studio\install-windows.ps1
```
Daarna: **[README-ADOBE-KNOPPEN.md](README-ADOBE-KNOPPEN.md)** (de knoppen in Adobe) → `node ~/.adobe-mcp/scripts/test-connections.mjs` → **[TEST-PRODUCTIES.md](TEST-PRODUCTIES.md)**.

## Wat de installer doet
1. Systeemcontrole: OS, Node, npm, Git, Claude Code, Codex, FFmpeg en de Adobe-apps met hun versie en compatibiliteit.
2. Installeert de drie servers in `~/.adobe-mcp/` op vastgezette, gecontroleerde versies.
3. Installeert het Premiere CEP-panel en het After Effects ScriptUI-panel. **Vraagt eerst toestemming** voor CEP PlayerDebugMode (beveiligingsinstelling).
4. Configureert Claude Code (`claude mcp add -s user`) en Codex (`~/.codex/config.toml`, `[mcp_servers.*]` in een beheerd blok).
5. Installeert skills in `~/.claude/skills` en `~/.agents/skills`, plus de huisstijl in `~/.adobe-mcp/brand`.
6. Maakt back-ups van alles wat het wijzigt in `~/.adobe-mcp/backups/<tijd>/`.
7. Test de verbindingen.

Telemetrie van de servers staat uit (`ANALYTICS_DISABLED=1`, `PREMIERE_MCP_TELEMETRY=0`). Alles draait lokaal via stdio, bestanden in temp-mappen en 127.0.0.1.
