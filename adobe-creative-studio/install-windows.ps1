# Adobe Creative Studio installer (Windows 10/11, PowerShell 5.1+)
# Installs & configures photoshop-mcp, Adobe_Premiere_Pro_MCP and after-effects-mcp
# for Claude Code and OpenAI Codex. Pinned to reviewed versions. Asks before security changes.
# Run:  powershell -NoProfile -ExecutionPolicy Bypass -File .\install-windows.ps1
param([switch]$Yes)
$ErrorActionPreference = 'Stop'

$Kit    = Split-Path -Parent $MyInvocation.MyCommand.Path
$Base   = Join-Path $env:USERPROFILE '.adobe-mcp'
$Stamp  = Get-Date -Format 'yyyy-MM-ddTHH-mm-ss'
$Backup = Join-Path $Base "backups\$Stamp"
New-Item -ItemType Directory -Force -Path $Backup | Out-Null
Start-Transcript -Path (Join-Path $Base "install-$Stamp.log") | Out-Null

$PsPkg    = '@alisaitteke/photoshop-mcp@1.7.38'
$PrRepo   = 'https://github.com/hetpatel-11/Adobe_Premiere_Pro_MCP.git'; $PrCommit = 'b644313abcd92b6bd0529dfa56542c314a580b8d'
$AeRepo   = 'https://github.com/Dakkshin/after-effects-mcp.git';         $AeCommit = '88d5fbf08b7ae9f015ee98e5f8c4904095cf8202'

function Ask($q, $default = 'n') {
  if ($Yes) { return $default -eq 'y' }
  $hint = if ($default -eq 'y') { 'Y/n' } else { 'y/N' }
  $a = Read-Host "$q [$hint]"; if (-not $a) { $a = $default }; return $a -match '^[Yy]'
}
function Hdr($t) { Write-Host "`n== $t ==" -ForegroundColor Cyan }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function Exec($file, [string[]]$a, $cwd = $PWD) {
  $p = Start-Process -FilePath $file -ArgumentList $a -WorkingDirectory $cwd -NoNewWindow -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "$file $($a -join ' ') failed ($($p.ExitCode))" }
}

# ---------------------------------------------------------------- 1. System check
Hdr '1. Systeemcontrole'
$os = Get-CimInstance Win32_OperatingSystem
Write-Host "OS:        $($os.Caption) $($os.Version) ($env:PROCESSOR_ARCHITECTURE)"
$nodeOk = $false
if (Have node) { $nv = (node -v); Write-Host "Node.js:   $nv (npm $(npm.cmd -v))"; $nodeOk = [int]($nv.TrimStart('v').Split('.')[0]) -ge 20 } else { Write-Host 'Node.js:   NOT FOUND' }
foreach ($t in 'git','claude','codex','ffmpeg') { if (Have $t) { Write-Host ("{0,-10} {1}" -f "$($t):", ((& $t --version 2>$null) | Select-Object -First 1)) } else { Write-Host ("{0,-10} NOT FOUND" -f "$($t):") } }

$apps = @{}
foreach ($n in 'Photoshop','Premiere Pro','After Effects') {
  $dir = Get-ChildItem 'C:\Program Files\Adobe' -Directory -Filter "Adobe $n*" -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
  if ($dir) {
    $exe = Get-ChildItem $dir.FullName -Recurse -Depth 2 -Include 'Photoshop.exe','Adobe Premiere Pro.exe','AfterFX.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    $v = if ($exe) { $exe.VersionInfo.ProductVersion } else { '?' }
    $apps[$n] = $dir.FullName; Write-Host "$($n): $($dir.Name)  v$v"
  } else { Write-Host "$($n): NOT FOUND" }
}
Write-Host "`nCompatibiliteit: Photoshop 2012+ (WebP 23.2+, UXP 24+) | Premiere Pro 2020+ (getest 26.0) | After Effects 2022+"

if (-not $nodeOk) {
  if ((Have winget) -and (Ask 'Node.js 20+ ontbreekt. Installeren via winget (OpenJS.NodeJS.LTS)?' 'n')) {
    winget install --id OpenJS.NodeJS.LTS -e --source winget
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
  } else { Write-Host 'Installeer Node.js 22 LTS van https://nodejs.org en start opnieuw.'; exit 1 }
}
if (-not (Have git)) { Write-Host 'Git is vereist: winget install Git.Git'; exit 1 }
$NodeBin = (Get-Command node).Source

# ---------------------------------------------------------------- 2. MCP servers
Hdr "2. MCP-servers installeren in $Base"
$psDir = Join-Path $Base 'photoshop'; New-Item -ItemType Directory -Force $psDir | Out-Null
if (-not (Test-Path "$psDir\package.json")) { '{"name":"adobe-studio-photoshop","private":true}' | Set-Content "$psDir\package.json" -Encoding ascii }
Exec 'npm.cmd' @('install','--prefix',"`"$psDir`"",$PsPkg,'--no-audit','--no-fund','--save-exact')
$PsEntry = Join-Path $psDir 'node_modules\@alisaitteke\photoshop-mcp\dist\index.js'

function Clone-Pinned($dir, $repo, $commit) {
  if (Test-Path "$dir\.git") { git -C $dir fetch --quiet origin } else { git clone --quiet $repo $dir }
  git -C $dir -c advice.detachedHead=false checkout --quiet $commit
  if ($LASTEXITCODE -ne 0) { throw "checkout $commit failed" }
}
$prDir = Join-Path $Base 'premiere'; Clone-Pinned $prDir $PrRepo $PrCommit
Exec 'npm.cmd' @('ci','--no-audit','--no-fund') $prDir; Exec 'npm.cmd' @('run','build') $prDir
$PrEntry = Join-Path $prDir 'dist\index.js'
$aeDir = Join-Path $Base 'after-effects'; Clone-Pinned $aeDir $AeRepo $AeCommit   # NOT the npm package 'after-effects-mcp' (different author)
Exec 'npm.cmd' @('ci','--no-audit','--no-fund') $aeDir
$AeEntry = Join-Path $aeDir 'build\index.js'
foreach ($f in $PsEntry,$PrEntry,$AeEntry) { if (-not (Test-Path $f)) { throw "Build failed: $f missing" } }

# ---------------------------------------------------------------- 3. Adobe bridge plugins
Hdr '3. Adobe-bridgeplugins'
$PrTemp = Join-Path $env:TEMP 'premiere-mcp-bridge'; New-Item -ItemType Directory -Force $PrTemp | Out-Null
$cep = Join-Path $env:APPDATA 'Adobe\CEP\extensions\MCPBridgeCEP'
if (Test-Path $cep) { Copy-Item $cep (Join-Path $Backup 'MCPBridgeCEP') -Recurse }
New-Item -ItemType Directory -Force $cep | Out-Null
Copy-Item (Join-Path $prDir 'cep-plugin\*') $cep -Recurse -Force
Write-Host "Premiere CEP-panel geinstalleerd: $cep"
Write-Host "`nBEVEILIGING: het panel is niet door Adobe gesigneerd en laadt alleen met CEP PlayerDebugMode=1"
Write-Host "(HKCU\Software\Adobe\CSXS.9..15). Dat staat ongesigneerde CEP-extensies toe voor jouw account."
if (Ask 'CEP PlayerDebugMode inschakelen voor het Premiere MCP-panel?' 'n') {
  reg export 'HKCU\Software\Adobe' (Join-Path $Backup 'HKCU-Software-Adobe.reg') /y | Out-Null
  foreach ($v in 9..15) { $k = "HKCU:\Software\Adobe\CSXS.$v"; New-Item -Path $k -Force | Out-Null; New-ItemProperty -Path $k -Name PlayerDebugMode -Value '1' -PropertyType String -Force | Out-Null }
  Write-Host 'PlayerDebugMode = 1  (terugdraaien: dubbelklik de .reg-back-up of verwijder de waarden)'
} else { Write-Host 'Overgeslagen: het Premiere-panel verschijnt pas nadat je dit inschakelt.' }

if ($apps['After Effects']) {
  $panels = Join-Path $apps['After Effects'] 'Support Files\Scripts\ScriptUI Panels'
  if (Ask "After Effects-panel kopieren naar '$panels' (vraagt beheerdersrechten)?" 'y') {
    $src = Join-Path $aeDir 'build\scripts\mcp-bridge-auto.jsx'
    if (Test-Path "$panels\mcp-bridge-auto.jsx") { Copy-Item "$panels\mcp-bridge-auto.jsx" $Backup }
    Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoProfile -Command `"New-Item -ItemType Directory -Force '$panels' | Out-Null; Copy-Item '$src' '$panels' -Force`""
    Write-Host 'AE-panel geinstalleerd.'
  }
} else { Write-Host 'After Effects niet gevonden: panel later handmatig kopieren.' }
Write-Host 'Photoshop: geen plugin nodig (COM/ExtendScript). Optionele UXP-bridge alleen voor Neural Filters.'

# ---------------------------------------------------------------- 4. Clients + skills
Hdr '4. Claude Code, Codex, skills en huisstijl'
& $NodeBin (Join-Path $Kit 'scripts\configure-clients.mjs') "--base=$Base" "--backup-dir=$Backup" "--node=$NodeBin" `
  "--ps-entry=$PsEntry" "--pr-entry=$PrEntry" "--ae-entry=$AeEntry" "--pr-temp=$PrTemp"
if ($LASTEXITCODE -ne 0) { throw 'configure-clients failed' }

# ---------------------------------------------------------------- 5. Test
Hdr '5. Verbindingstest'
Write-Host 'Open Photoshop, Premiere Pro (project open + MCP Bridge gestart) en After Effects (panel open).'
if (Ask 'Verbindingen nu testen?' 'y') { & $NodeBin (Join-Path $Base 'scripts\test-connections.mjs') }

Hdr 'Klaar'
Write-Host "Back-ups: $Backup"; Write-Host "Knoppen:  $Base\README-ADOBE-KNOPPEN.md"
Write-Host 'Herstart Claude Code en Codex.'
Stop-Transcript | Out-Null
