# Verbinding activeren in Adobe: welke knoppen klik je?

Doe dit één keer na de installer. Daarna hoef je per sessie alleen de app (en het panel) te openen.

## Adobe Photoshop
Photoshop heeft **geen plugin** nodig. De MCP stuurt Photoshop rechtstreeks aan via AppleScript (macOS) of COM (Windows).

1. Open **Photoshop**.
2. **macOS, de eerste keer:** er verschijnt *"Terminal" (of "Claude"/"Codex") wil "Adobe Photoshop" besturen*. Klik daar op **OK**.
   - Klikte je per ongeluk op Weigeren? Ga dan naar  → **Systeeminstellingen → Privacy en beveiliging → Automatisering**, zoek je terminal-app en zet de schakelaar **Adobe Photoshop** aan.
3. Windows: niets te doen.
4. Test in Claude Code/Codex: *"Run photoshop_ping"*.

**Optioneel (alleen voor Neural Filters):** UXP-bridge
1. Creative Cloud-app → **Apps → Alle apps** → installeer **UXP Developer Tools**.
2. Photoshop → **Instellingen (Preferences) → Plug-ins** → vink **Ontwikkelaarsmodus inschakelen (Enable Developer Mode)** aan en herstart Photoshop.
3. UXP Developer Tools → **Add Plugin** → kies `~/.adobe-mcp/photoshop/node_modules/@alisaitteke/photoshop-mcp/uxp-plugin/manifest.json` → **•••** → **Load**.
4. Photoshop → **Plug-ins → MCP Bridge** (laat het panel open).

## Adobe Premiere Pro
1. De installer heeft gevraagd of **CEP PlayerDebugMode** aan mag. Zonder dat verschijnt het panel niet.
2. macOS: **Premiere Pro → Settings (Instellingen) → Plugins** → vink **Enable developer mode** aan en herstart Premiere (staat zo in de officiële Quickstart).
3. Open of maak een **project** (*File → New → Project*). De MCP werkt alleen als er een project open is.
4. **Window → Extensions → MCP Bridge (CEP)**.
5. Vul bij **Temp Directory** in:
   - macOS: `/tmp/premiere-mcp-bridge`
   - Windows: `%TEMP%\premiere-mcp-bridge` (de installer toont het volledige pad)
6. Klik **Save Configuration** → **Start Bridge** → **Test Connection**.
7. Privacy (optioneel): vink **Share anonymous usage data** uit. De installer zet telemetrie al uit met `PREMIERE_MCP_TELEMETRY=0`.
8. Werkt het niet? Klik **Run Diagnostics**. Na een update: rechtsklik op het panel → **Reload**.
9. Test: *"Run verify_premiere_connection. Make no changes."*

## Adobe After Effects
1. macOS: **After Effects → Settings → Scripting & Expressions**. Windows: **Edit → Preferences → Scripting & Expressions**.
2. Vink **Allow Scripts to Write Files and Access Network** aan → **OK** → herstart After Effects.
3. Open een project en kies **Window → mcp-bridge-auto.jsx** (onderaan het Window-menu).
4. Laat het panel open en zorg dat **Auto-run commands** is aangevinkt.
5. Test: *"Run get-help, then run-script getProjectInfo and get-results."*
6. **Logo importeren** (de MCP kan geen bestanden importeren): selecteer de compositie → **File → Scripts → Run Script File…** → kies `~/.adobe-mcp/scripts/ae-import-logo.jsx`.
7. **Renderen** (ook niet via de MCP): **Composition → Add to Adobe Media Encoder Queue** → kies een preset → groene **▶**. Of **Composition → Add to Render Queue** → **Render**.

## Alles in één keer testen
```
node ~/.adobe-mcp/scripts/test-connections.mjs
```
Herstart Claude Code en Codex na de installatie. Controleer daarna in Claude Code met `/mcp` en in Codex met `codex mcp list` of `photoshop`, `premiere-pro` en `after-effects` erin staan.
