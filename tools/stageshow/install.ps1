# Installs the Stageshow skill for Claude Code on user level (Windows).
# Safe to run again: it backs up first, never deletes, and keeps your scenes.
[CmdletBinding()]
param(
  [string]$DemoDir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Stageshow-demo'),
  [switch]$SkipVideo
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# The exact upstream version that was reviewed (Stageshow 1.1.1, MIT)
$Commit = '299140fafd08df55a9c234e610c3f64af3f45531'
$onWindows = $env:OS -eq 'Windows_NT'
$userHome = [Environment]::GetFolderPath('UserProfile')
$claude = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $userHome '.claude' }
$skills = Join-Path $claude 'skills'
$npm = if ($onWindows) { 'npm.cmd' } else { 'npm' }

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Has($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Run($what, [scriptblock]$command) {
  & $command
  if ($LASTEXITCODE -ne 0) { throw "$what is mislukt (code $LASTEXITCODE)." }
}
function Copy-Tree($from, $to) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  foreach ($item in Get-ChildItem -LiteralPath $from -Force) {
    if ($item.Name -eq 'node_modules') { continue }
    $target = Join-Path $to $item.Name
    if ($item.PSIsContainer) { Copy-Tree $item.FullName $target }
    else { Copy-Item -LiteralPath $item.FullName -Destination $target -Force }
  }
}
function Install-Package($id, $name) {
  if (-not (Has 'winget')) { throw "$name ontbreekt en winget is niet beschikbaar. Installeer $name handmatig en start dit script opnieuw." }
  Write-Host "$name wordt geinstalleerd via winget..."
  winget install --id $id --exact --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Host
  $env:Path = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'), $env:Path) -join ';'
}
function Test-Node {
  if (-not (Has 'node')) { return $false }
  return [version]((node --version).TrimStart('v')) -ge [version]'20.19'
}

Step '1/6 Back-up van de bestaande configuratie'
$backup = Join-Path $userHome ('claude-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($name in 'settings.json', 'settings.local.json', 'CLAUDE.md', 'keybindings.json') {
  $file = Join-Path $claude $name
  if (Test-Path -LiteralPath $file) { Copy-Item -LiteralPath $file -Destination $backup }
}
foreach ($name in 'skills', 'commands', 'agents') {
  $dir = Join-Path $claude $name
  if (Test-Path -LiteralPath $dir) { Copy-Tree $dir (Join-Path $backup $name) }
}
$files = @(Join-Path $userHome '.claude.json')
if ($env:APPDATA) { $files += Join-Path $env:APPDATA 'Claude\claude_desktop_config.json' }
foreach ($file in $files) { if (Test-Path -LiteralPath $file) { Copy-Item -LiteralPath $file -Destination $backup } }
Write-Host "Back-up: $backup"

Step '2/6 Afhankelijkheden'
if (-not (Test-Node)) {
  Install-Package 'OpenJS.NodeJS.LTS' 'Node.js LTS'
  if (-not (Test-Node)) { throw 'Node.js 20.19 of nieuwer is niet gevonden. Open een nieuw venster en start dit script opnieuw.' }
}
Write-Host "Node.js $(node --version)"
if (-not $SkipVideo -and -not (Has 'ffmpeg')) {
  Install-Package 'Gyan.FFmpeg' 'FFmpeg'
  if (-not (Has 'ffmpeg')) {
    Write-Warning 'FFmpeg is nog niet zichtbaar in dit venster. De demo wordt nu zonder video gemaakt.'
    $SkipVideo = $true
  }
}
if ($onWindows -and -not $env:CHROME_PATH) {
  $roots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ }
  $chrome = $roots | ForEach-Object { Join-Path $_ 'Google\Chrome\Application\chrome.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if ($chrome) { Write-Host 'Google Chrome gevonden' }
  else {
    $edge = $roots | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $edge) { throw 'Google Chrome of Microsoft Edge is nodig. Installeer een van beide en start dit script opnieuw.' }
    # Stageshow looks for Chrome only; CHROME_PATH points it at Edge
    [Environment]::SetEnvironmentVariable('CHROME_PATH', $edge, 'User')
    $env:CHROME_PATH = $edge
    Write-Host 'Chrome niet gevonden; Microsoft Edge ingesteld via CHROME_PATH'
  }
}

Step '3/6 Stageshow installeren op gebruikersniveau'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('stageshow-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $zip = Join-Path $temp 'skills.zip'
  Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/benjitaylor/skills/archive/$Commit.zip" -OutFile $zip
  Expand-Archive -LiteralPath $zip -DestinationPath $temp
  $source = Get-ChildItem -LiteralPath $temp -Directory | ForEach-Object { Join-Path $_.FullName 'stageshow' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $source) { throw 'De download bevat geen stageshow-map.' }
  $stageshow = Join-Path $skills 'stageshow'
  Copy-Tree $source $stageshow
} finally { Remove-Item -LiteralPath $temp -Recurse -Force }
Copy-Tree (Join-Path $PSScriptRoot 'stageshow-export') (Join-Path $skills 'stageshow-export')
$scene = Join-Path $stageshow 'examples/clean-dashboard'
if (Test-Path -LiteralPath $scene) { Write-Host 'Demoscene bestaat al en blijft ongewijzigd' }
else { Copy-Tree (Join-Path $PSScriptRoot 'demo/clean-dashboard') $scene }
Write-Host "Geinstalleerd in $skills"

Push-Location $stageshow
try {
  Step '4/6 Pakketten installeren en beveiligingsupdates toepassen'
  Run 'npm install' { & $npm install --no-fund --no-audit }
  & $npm audit fix --no-fund
  if ($LASTEXITCODE -ne 0) { Write-Warning 'npm audit meldt nog open punten; zie hierboven.' }

  Step '5/6 Controles'
  Run 'De typecontrole' { & $npm run --silent typecheck }
  Run 'De CSS-controle' { & $npm run --silent check:css }
  foreach ($skill in 'stageshow', 'stageshow-export') {
    $head = Get-Content -LiteralPath (Join-Path $skills "$skill/SKILL.md") -TotalCount 2
    if ($head[0] -ne '---' -or $head[1] -ne "name: $skill") { throw "SKILL.md van $skill is ongeldig." }
  }
  Write-Host 'SKILL.md-bestanden zijn geldig'
} finally { Pop-Location }

Step '6/6 Demo exporteren (dit kan enkele minuten duren)'
$formats = if ($SkipVideo) { 'html,png' } else { 'html,png,mp4,webm,gif' }
Run 'De demo-export' { node (Join-Path $skills 'stageshow-export/scripts/export.mjs') clean-dashboard --formats $formats --out $DemoDir }

Write-Host "`nKlaar." -ForegroundColor Green
Write-Host "Skill:   $stageshow"
Write-Host "Demo:    $DemoDir"
Write-Host "Back-up: $backup"
if (Has 'claude') { Write-Host 'Start Claude Code opnieuw en typ /stageshow' }
else { Write-Warning 'Het commando "claude" is niet gevonden. In de Claude-app werkt /stageshow in een lokale Code-sessie; voor de terminal moet Claude Code nog worden geinstalleerd.' }
if ($onWindows) { Invoke-Item (Join-Path $DemoDir 'clean-dashboard.html') }
