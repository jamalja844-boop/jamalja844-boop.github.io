<#
  install.ps1 — installeert de Video & Website Studio-skills voor Claude Code op Windows (PowerShell 5.1+ of 7).

    .\install.ps1                  interactief
    .\install.ps1 -Yes             geen vragen; bestaande skills met dezelfde naam worden eerst geback-upt
    .\install.ps1 -SkillsOnly      alleen de skills kopiëren
    .\install.ps1 -SystemDeps      ook ffmpeg / Python / Node via winget installeren (met bevestiging)
    .\install.ps1 -Dest <map>      andere skills-map (standaard %USERPROFILE%\.claude\skills)
    .\install.ps1 -Official        ook de officiële skills (Unslop Anything, HyperFrames, Remotion) op de vastgepinde versie,
                                   per groep eerst review + bevestiging (vereist git, python en npx)

  Veiligheid: nooit overschrijven zonder back-up en toestemming; geen API-sleutels; niets wordt gepubliceerd.
  Uitvoeren als het script geblokkeerd wordt:  powershell -ExecutionPolicy Bypass -File .\install.ps1
  Tip: de bash-tests (tests/test.sh) draaien in Git Bash of WSL.
#>
param([switch]$Yes, [switch]$SkillsOnly, [switch]$SystemDeps, [switch]$Official, [string]$Dest = "$env:USERPROFILE\.claude\skills")
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Studio = if ($env:STUDIO_HOME) { $env:STUDIO_HOME } else { "$env:USERPROFILE\.claude\studio" }
$PyPkgs = @('faster-whisper==1.2.1', 'auto-editor==31.12.0')
$PyOptional = @('manim==0.22.1')
$NodePkgs = @('playwright@1.63.0', 'axe-core@4.14.1')

function Ask($q) { if ($Yes) { return $true }; $a = Read-Host "  $q [j/N]"; return $a -match '^[jJyY]' }
function Step($t) { Write-Host "`n▶ $t" -ForegroundColor Cyan }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }

Step "Omgeving"
Write-Host "  Windows $([Environment]::OSVersion.Version)  skills → $Dest  tools → $Studio"
foreach ($c in 'node', 'npm', 'python', 'ffmpeg') {
  if (Have $c) { Write-Host "  ✔ $c" } else { Write-Host "  ! $c ontbreekt" -ForegroundColor Yellow }
}

Step "Skills installeren"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
$Backup = "$env:USERPROFILE\.claude\skills-backup\$(Get-Date -Format yyyyMMdd-HHmmss)"
foreach ($src in Get-ChildItem "$Here\skills" -Directory) {
  if (-not (Test-Path "$($src.FullName)\SKILL.md")) { continue }
  $tgt = Join-Path $Dest $src.Name
  if (Test-Path $tgt) {
    if (-not (Ask "Skill '$($src.Name)' bestaat al. Back-up maken en vervangen?")) { Write-Host "  - $($src.Name) overgeslagen"; continue }
    New-Item -ItemType Directory -Force -Path $Backup | Out-Null
    Move-Item $tgt (Join-Path $Backup $src.Name)
    Write-Host "  ↺ back-up: $Backup\$($src.Name)"
  }
  # robocopy: kopieert zonder build-mappen; exitcodes < 8 betekenen succes
  robocopy $src.FullName $tgt /E /NFL /NDL /NJH /NJS /NP /XD node_modules out output dist vendor .hyperframes | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Kopiëren van $($src.Name) mislukt" }
  Write-Host "  ✔ $($src.Name)"
}
if ($Official) {
  Step "Officiële skills (vastgepind in skill-manager\manifest.json)"
  $env:CLAUDE_SKILLS_DIR = $Dest; $env:HYPERFRAMES_NO_TELEMETRY = "1"; $env:DO_NOT_TRACK = "1"
  $mgr = Join-Path $Here "skills\skill-manager\scripts\manage.py"
  foreach ($g in 'unslop-anything', 'hyperframes', 'remotion') {
    python $mgr install-official $g
    if ($LASTEXITCODE -ne 0) { Write-Host "  ! review van $g mislukt — overgeslagen"; continue }
    if (Ask "Officiële skills '$g' installeren (zie review hierboven)?") {
      python $mgr install-official $g --confirm
      if ($LASTEXITCODE -ne 0) { Write-Host "  ! installatie van $g mislukt; herstel met: python $mgr backups" }
    }
  }
}
if ($SkillsOnly) { Write-Host "`nKlaar (alleen skills)."; exit 0 }

if ($SystemDeps) {
  Step "Systeempakketten (winget)"
  $pk = @()
  if (-not (Have ffmpeg)) { $pk += 'Gyan.FFmpeg' }
  if (-not (Have node)) { $pk += 'OpenJS.NodeJS.LTS' }
  if (-not (Have python)) { $pk += 'Python.Python.3.12' }
  if ($pk.Count -and (Ask "Installeren via winget: $($pk -join ', ')?")) {
    foreach ($p in $pk) { winget install --id $p -e --accept-source-agreements --accept-package-agreements }
    Write-Host "  Open daarna een nieuwe terminal zodat PATH wordt bijgewerkt."
  }
}

Step "Python-tools ($Studio\.venv)"
if (Have python) {
  New-Item -ItemType Directory -Force -Path $Studio | Out-Null
  if (-not (Test-Path "$Studio\.venv\Scripts\python.exe")) { python -m venv "$Studio\.venv" }
  $vpy = "$Studio\.venv\Scripts\python.exe"
  & $vpy -m pip install --quiet --upgrade pip
  & $vpy -m pip install --quiet @PyPkgs; if ($LASTEXITCODE -eq 0) { Write-Host "  ✔ $($PyPkgs -join ' ')" }
  & $vpy -m pip install --quiet @PyOptional
  if ($LASTEXITCODE -eq 0) { Write-Host "  ✔ $($PyOptional -join ' ')" } else { Write-Host "  ! Manim niet geïnstalleerd (zie docs.manim.community voor Windows)" -ForegroundColor Yellow }
} else { Write-Host "  ! Python ontbreekt: ondertitels/auto-editor/Manim niet beschikbaar" -ForegroundColor Yellow }

Step "Node-tools ($Studio\node_modules)"
if (Have npm) {
  New-Item -ItemType Directory -Force -Path $Studio | Out-Null
  if (-not (Test-Path "$Studio\package.json")) { '{ "name": "claude-studio-tools", "private": true }' | Set-Content "$Studio\package.json" -Encoding UTF8 }
  npm install --prefix $Studio --no-audit --no-fund --loglevel=error @NodePkgs
  if ((-not $env:CHROMIUM_PATH) -and (Ask "Chromium voor Playwright downloaden (~170 MB)?")) { npx --prefix $Studio playwright install chromium }
} else { Write-Host "  ! Node.js ontbreekt" -ForegroundColor Yellow }

Step "Klaar"
Write-Host "  Gebruik in Claude Code: /creative-director, /ffmpeg-studio, /website-developer, ... (zie README.md)"
Write-Host "  Op Windows: Python-scripts starten met $Studio\.venv\Scripts\python.exe"
