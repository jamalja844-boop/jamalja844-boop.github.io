# CLEAN BUSINESS PRO - installatie van de TESTOMGEVING (Windows 10/11)
# Start via "TESTOMGEVING installeren.bat". Gebruikt een eigen SQLite-database; PostgreSQL is niet nodig.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"

function Stap($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Fout($t) { Write-Host "FOUT: $t" -ForegroundColor Red; if (-not $env:CLEAN_UNATTENDED) { Read-Host "Druk op Enter om af te sluiten" }; exit 1 }
function Heeft($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Installeer($id, $naam) {
  if (-not (Heeft "winget")) { Fout "$naam ontbreekt en winget is niet beschikbaar. Installeer $naam handmatig (zie docs\TESTOMGEVING.md)." }
  if ((Read-Host "Een werkende $naam is niet gevonden. Nu gratis installeren via winget? (j/n)") -ne "j") { Fout "$naam is vereist." }
  winget install --id $id -e --accept-package-agreements --accept-source-agreements
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
# Echt proefdraaien: een beschadigde Python meldt wel een versie, maar mist onderdelen (bijv. string.templatelib in 3.14)
$PyTest = "import sys, ssl, sqlite3, ctypes, venv, ensurepip; v = sys.version_info[:2]; v >= (3, 14) and __import__('string.templatelib'); print('OK|' + sys.executable if (3, 11) <= v <= (3, 14) and sys.maxsize > 2**32 else '')"
function Test-Python($exe, $extra = @()) {
  $ErrorActionPreference = "Continue"   # een melding op stderr is hier geen fout
  try { $r = & $exe @extra -c $PyTest 2>$null } catch { return }
  $ok = @($r) -match '^OK\|' | Select-Object -Last 1
  if ($ok) { return $ok.Substring(3).Trim() }
}
function Zoek-Python {
  # Geeft het pad van een werkende 64-bits Python (3.11 t/m 3.14), of niets
  if (Heeft "py") { $r = Test-Python "py" @("-3"); if ($r) { return $r } }
  if (Heeft "python") { $r = Test-Python "python"; if ($r) { return $r } }
  $mappen = @("$env:LOCALAPPDATA\Programs\Python\Python3*", "$env:LOCALAPPDATA\Python\pythoncore-3*", "$env:ProgramW6432\Python3*")
  foreach ($exe in (Get-ChildItem -Path ($mappen | ForEach-Object { "$_\python.exe" }) -ErrorAction SilentlyContinue)) {
    $r = Test-Python $exe.FullName; if ($r) { return $r }
  }
}

if ($env:APP_ENV -ne "proef") { Fout "Start dit via 'TESTOMGEVING installeren.bat'." }
Write-Host "CLEAN BUSINESS PRO - TESTOMGEVING" -ForegroundColor Green
Write-Host "Fictieve gegevens. Er kan vanuit deze omgeving niets echt worden verstuurd."

& (Join-Path $PSScriptRoot "stoppen.ps1") 3100,8100   # bij bijwerken: anders houdt het draaiende programma bestanden vast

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
function Zoek-VPy { @(".venv-proef\Scripts\python.exe", ".venv-proef/bin/python") | Where-Object { Test-Path $_ } | Select-Object -First 1 }
$VPy = Zoek-VPy
if ((Test-Path ".venv-proef") -and -not ($VPy -and (Test-Python $VPy))) {
  Write-Host "Eerdere, onvolledige Python-omgeving wordt vernieuwd."
  Remove-Item ".venv-proef" -Recurse -Force
}
if (-not (Test-Path ".venv-proef")) { & $Py -m venv .venv-proef }
$VPy = Zoek-VPy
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
if (-not $env:CLEAN_UNATTENDED) { Read-Host "Druk op Enter om af te sluiten" }
