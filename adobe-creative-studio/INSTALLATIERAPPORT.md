# Installatierapport: Adobe AI Creative Studio
Datum: 14 december 2026 · Opgesteld in een Claude Code-cloudsessie (Linux-container)

## 0. Status in één oogopslag
| Onderdeel | Status |
|---|---|
| Repositories gelezen en op beveiliging gecontroleerd | ✅ Gedaan |
| Drie MCP-servers gebouwd en gestart (stdio, tools gemeld) | ✅ Getest in de cloudcontainer |
| Installer macOS: end-to-end gedraaid (testmodus, schone gebruiker) | ✅ Geslaagd |
| Installer Windows: PowerShell-parse-controle | ✅ Geslaagd (niet op echte Windows gedraaid) |
| Configuratie Claude Code (`claude mcp list`) | ✅ Alle 3 geregistreerd |
| Configuratie Codex (`codex mcp list`, codex-cli 0.177.4) | ✅ Alle 3 geregistreerd, bestaande config behouden |
| 10 skills + huisstijlprofiel | ✅ Geïnstalleerd en getest |
| **Installatie op jouw computer** | ⏳ **Nog niet uitgevoerd**: je computer was niet gekoppeld aan deze sessie |
| **Live verbinding met Adobe + de 3 testproducties** | ⏳ **Nog niet mogelijk**: Adobe draait niet in de cloud |

## 1. Systeemcontrole
**Cloudcontainer (waar dit is gebouwd):** Ubuntu 24.04 · Node v22.23.5 · npm 10.9.9 · Git 2.43.0 · Claude Code aanwezig · Codex niet aanwezig (codex-cli 0.177.4 tijdelijk geïnstalleerd om te testen) · FFmpeg aanwezig · geen Adobe-apps (die draaien alleen op macOS/Windows).

**Jouw computer:** wordt automatisch gecontroleerd door de installer (OS, Node ≥ 20, npm, Git, Claude Code, Codex, FFmpeg, Photoshop, Premiere Pro en After Effects met hun versienummers). Het resultaat staat in `~/.adobe-mcp/install-<tijd>.log`.

## 2. Versies en compatibiliteit
| Server | Versie | Tools | Adobe-vereiste | Node |
|---|---|---|---|---|
| photoshop (`@alisaitteke/photoshop-mcp`) | 1.7.38 | 128 | Photoshop 2012+ · WebP/AVIF 23.2+ · Generative Fill 24+ · Generative Upscale 27+ · UXP-bridge 24+ | 18+ |
| premiere-pro (hetpatel-11) | 1.2.11 · commit `b644313` | 5 meta-tools → ~280 Premiere-tools | Premiere Pro 2020 (v14)+, getest op 26.0 · CEP-panel v1.1.6 | 20+ |
| after-effects (Dakkshin) | 1.0.0 · commit `88d5fbf` | 13 | After Effects 2022+ | 14+ |

## 3. Beveiligingscontrole
- **Bronnen:** alle drie zijn openbare GitHub-repositories met een MIT-licentie. Ze zijn vastgezet op de gecontroleerde versie/commit, zodat een latere wijziging niet ongemerkt binnenkomt.
- **⚠ Naamsverwarring:** het npm-pakket `after-effects-mcp` is van een *andere* auteur (a-y-ibrahim). De installer gebruikt daarom alleen de GitHub-repository van Dakkshin.
- **Installatiescripts:** After Effects heeft `postinstall: npm run build` (alleen esbuild). Photoshop heeft `prepare` (bouwt alleen vanuit een broncheckout en doet niets bij een npm-installatie). Premiere heeft geen install-hooks.
- **Netwerk:** alle servers draaien lokaal via stdio. Photoshop gebruikt AppleScript/COM, plus optioneel een UXP-bridge op `127.0.0.1:38452`. Premiere gebruikt bestanden in `/tmp/premiere-mcp-bridge` en After Effects bestanden in `~/Documents/ae-mcp-bridge`. **Telemetrie** (Photoshop → Rybbit, Premiere → Cloudflare-worker) staat **uit**.
- **Beveiligingsinstellingen:** de installer vraagt eerst toestemming voor **CEP PlayerDebugMode** (staat standaard op *nee*). Die instelling is nodig omdat het Premiere-panel niet door Adobe gesigneerd is. Terugdraaien kan met `uninstall-debugmode-macos.sh` of met de `.reg`-back-up op Windows.
- **After Effects-instelling** *Allow Scripts to Write Files and Access Network* moet je zelf aanzetten (zie de knoppenhandleiding). De installer verandert dat niet.
- **Kanttekening AE-bridge:** het panel leest opdrachten uit een lokaal JSON-bestand en voert alleen een vaste lijst van 18 scripts uit. Geen willekeurige code via MCP.

## 4. Configuraties
- **Claude Code:** `claude mcp add <naam> -s user -e … -- <node> <entry>`, opgeslagen in `~/.claude.json` (back-up vooraf).
- **Codex:** `~/.codex/config.toml` krijgt een beheerd blok (`# >>> adobe-creative-studio >>>`) met `[mcp_servers."photoshop"]`, `[mcp_servers."premiere-pro"]` en `[mcp_servers."after-effects"]`, met `command`, `args`, `env`, `startup_timeout_sec = 60` en `tool_timeout_sec = 900`. Een tweede run vervangt alleen dat blok. Bestaande servers blijven staan. Gebruik je al een tabel met dezelfde naam, dan wordt Codex overgeslagen met een melding.
- **Back-ups:** `~/.adobe-mcp/backups/<tijd>/` (bevat `.claude.json`, `config.toml`, eerdere skills en panels, en de CSXS-registerwaarden).

## 5. Skills (Claude Code: `~/.claude/skills` · Codex: `~/.agents/skills`)
adobe-creative-studio (router) · photoshop-designer · premiere-video-editor · after-effects-animator · automatic-video-production · commercial-video-maker · logo-animation · social-media-designer · youtube-video-editor · website-image-designer.
Alle skills volgen dezelfde regels: alleen het originele logo, originelen nooit overschrijven (output in `~/AdobeStudio/output/<datum>/`) en toestemming vragen voor betaalde diensten (Firefly-credits, TTS, stock) en publicaties.
**Integratie:** de installer zoekt Remotion-, HyperFrames-, FFmpeg- en WhisperX-skills en -programma's en schrijft ze in `~/.adobe-mcp/integrations.json`. De skills gebruiken ze als ze aanwezig zijn. In deze cloudsessie waren ze niet aanwezig.

## 6. Huisstijl Clean Schoonmaakbedrijf B.V. (van de website gehaald)
Kleuren #13517C · #1B6CA8 · #0F4265 · accent #14B8A6 · fonts Poppins SemiBold en Roboto · 030-2378037 · info@cleanschoonmaakbedrijf.nl · KvK 86104292. De originele logo's (kleur en wit) staan in `brand/logo/`.
**⚠ Het logo op de website is maar 360×142 px.** Dat is te klein voor een A3-poster of 4K-video. Lever je master-logo aan (AI/SVG/PDF of een grote PNG) als `clean-schoonmaakbedrijf-logo-master.*`.

## 7. Beschikbare functies per app
- **Photoshop:** documenten, lagen, tekst, maskers, filters, recepten (achtergrond verwijderen, portret verbeteren, voorbereiden voor web), artboards, data-sets/CSV-kaarten, Firefly (betaald), export naar PSD/PNG/JPG/WebP/AVIF.
- **Premiere Pro:** project/sequence, import, knippen/trimmen, overgangen, Lumetri, audio, captions, markers en export (Full HD/4K) via ~280 tools.
- **After Effects:** composities, tekst-, shape- en solid-lagen, camera, nulls, keyframes, expressions, maskers, track mattes, 3D, blend modes en 9 effecttemplates. **Beperkingen:** bestanden importeren en renderen kan niet via de MCP. Daarvoor is er `ae-import-logo.jsx` en een knop in de Render Queue.

## 8. Testresultaten
| Test | Resultaat |
|---|---|
| photoshop server start | ✅ photoshop-mcp 1.7.38, 128 tools |
| premiere-pro server start | ✅ 1.2.11, 5 meta-tools |
| after-effects server start | ✅ AfterEffectsServer 1.0.0, 13 tools |
| `photoshop_ping` | ⏳ "Photoshop was not found" (verwacht: niet aanwezig in de cloud) |
| `verify_premiere_connection` | ⏳ `premiere_not_running` (verwacht) |
| AE `run-script` → `get-results` | ⏳ opdracht in de wachtrij, geen panel (verwacht) |
| Testposter, 30s-video, logo-animatie | ⏳ Volgen na de installatie op je computer (zie TEST-PRODUCTIES.md) |

**Hersteld tijdens het testen:** (1) de macOS-installer gebruikte een bash-4-functie die niet werkt in de standaard bash 3.2 van macOS. (2) Windows-paden met spaties braken de `claude mcp add`-aanroep. (3) De verbindingstest gaf een vals "OK" voor After Effects. Alle drie zijn opgelost. Punt 1 en 3 zijn opnieuw getest. Punt 2 kon alleen worden gecontroleerd, niet op een echte Windows-pc gedraaid.
