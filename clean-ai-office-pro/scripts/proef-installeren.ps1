# CLEAN BUSINESS PRO - installatie van de TESTOMGEVING (Windows 10/11)
# Start via "TESTOMGEVING installeren.bat". Gebruikt een eigen SQLite-database; PostgreSQL is niet nodig.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"

function Stap($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Fout($t) { Write-Host "FOUT: $t" -ForegroundColor Red; Read-Host "Druk op Enter om af te sluiten"; exit 1 }
function Heeft($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Installeer($id, $naam) {
  if (-not (Heeft "winget")) { Fout "$naam ontbreekt en winget is niet beschikbaar. Installeer $naam handmatig (zie docs\TESTOMGEVING.md)." }
  if ((Read-Host "$naam is niet gevonden. Nu gratis installeren via winget? (j/n)") -ne "j") { Fout "$naam is vereist." }
  winget install --id $id -e --accept-package-agreements --accept-source-agreements
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
function Zoek-Python {
  # Geeft het pad van een geschikte Python (3.11 t/m 3.14), of niets
  foreach ($p in @(@("py", "-3"), @("python"))) {
    if (-not (Heeft $p[0])) { continue }
    $extra = @($p | Select-Object -Skip 1)
    try { $r = & $p[0] @extra -c "import sys; print(sys.executable if (3,11) <= sys.version_info[:2] <= (3,14) else '')" 2>$null } catch { continue }
    if ($r) { return "$r".Trim() }
  }
}

if ($env:APP_ENV -ne "proef") { Fout "Start dit via 'TESTOMGEVING installeren.bat'." }
Write-Host "CLEAN BUSINESS PRO - TESTOMGEVING" -ForegroundColor Green
Write-Host "Fictieve gegevens. Er kan vanuit deze omgeving niets echt worden verstuurd."

Stap "Python controleren"
$Py = Zoek-Python
if (-not $Py) { Installeer "Python.Python.3.12" "Python 3.12"; $Py = Zoek-Python }
if (-not $Py) { Fout "Python is nog niet gevonden. Start de computer opnieuw op en probeer het nogmaals." }
Write-Host $Py

Stap "Node.js controleren"
if (-not (Heeft "node")) { Installeer "OpenJS.NodeJS.LTS" "Node.js LTS" }
if (-not (Heeft "node")) { Fout "Node.js is nog niet gevonden. Start de computer opnieuw op en probeer het nogmaals." }
Write-Host "Node $(node --version)"

Stap "Server installeren"
Push-Location $Backend
New-Item -ItemType Directory -Force -Path "proefdata" | Out-Null
if (-not (Test-Path ".venv-proef")) { & $Py -m venv .venv-proef }
$VPy = @(".venv-proef\Scripts\python.exe", ".venv-proef/bin/python") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $VPy) { Fout "De Python-omgeving kon niet worden gemaakt." }
& $VPy -m pip install --quiet --disable-pip-version-check -r requirements.txt (Join-Path $Root "connector")
if ($LASTEXITCODE -ne 0) { Fout "Installatie van Python-pakketten mislukt. Controleer de internetverbinding." }
& $VPy -c "from app.main import setup_database; setup_database()"
if ($LASTEXITCODE -ne 0) { Fout "De testdatabase kon niet worden gemaakt. Zie de melding hierboven." }
Pop-Location

Stap "Webinterface bouwen (enkele minuten)"
Push-Location $Frontend
$env:NEXT_TELEMETRY_DISABLED = "1"
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fout "npm ci mislukt. Controleer de internetverbinding." }
& npm run build
if ($LASTEXITCODE -ne 0) { Fout "Bouwen van de webinterface mislukt." }
Pop-Location

Write-Host ""
Write-Host "De testomgeving is klaar." -ForegroundColor Green
$pw = Join-Path $Backend "proefdata/EERSTE_WACHTWOORD.txt"
if (Test-Path $pw) { Get-Content $pw }
Write-Host "Starten: 'TESTOMGEVING starten.bat' of de snelkoppeling op het bureaublad."
Read-Host "Druk op Enter om af te sluiten"
