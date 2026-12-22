# CLEAN AI OFFICE PRO - installatieprogramma voor Windows 10/11
# Start via "Installeren.bat" (dubbelklikken). Er worden geen externe acties uitgevoerd.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"

function Stap($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Fout($t) { Write-Host "FOUT: $t" -ForegroundColor Red; Read-Host "Druk op Enter om af te sluiten"; exit 1 }
function Heeft($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Vernieuw-Path { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function Willekeurig($n) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }

function Zoek-PgBin {
  if (Heeft "psql") { return Split-Path -Parent (Get-Command psql).Source }
  $kandidaten = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
  foreach ($k in $kandidaten) { $b = Join-Path $k.FullName "bin"; if (Test-Path (Join-Path $b "psql.exe")) { return $b } }
  return $null
}

function Installeer-Met-Winget($id, $naam) {
  if (-not (Heeft "winget")) { Fout "$naam ontbreekt en winget is niet beschikbaar. Installeer $naam handmatig (zie docs\INSTALLATIE.md)." }
  $ok = Read-Host "$naam is niet gevonden. Nu installeren via winget? (j/n)"
  if ($ok -ne "j") { Fout "$naam is vereist." }
  winget install --id $id -e --accept-package-agreements --accept-source-agreements
  Vernieuw-Path
}

Write-Host "CLEAN AI OFFICE PRO - installatie" -ForegroundColor Green
Write-Host "Clean Schoonmaakbedrijf B.V., Zeist"

Stap "Python controleren"
$Py = $null
if (Heeft "py") { try { & py -3 --version | Out-Null; $Py = "py -3" } catch {} }
if (-not $Py -and (Heeft "python")) { $v = & python --version 2>&1; if ($v -match "Python 3\.(1[1-9])") { $Py = "python" } }
if (-not $Py) { Installeer-Met-Winget "Python.Python.3.12" "Python 3.12"; $Py = "py -3" }
Write-Host (Invoke-Expression "$Py --version")

Stap "Node.js controleren"
if (-not (Heeft "node")) { Installeer-Met-Winget "OpenJS.NodeJS.LTS" "Node.js LTS" }
Write-Host "Node $(node --version)"

Stap "PostgreSQL controleren"
$PgBin = Zoek-PgBin
if (-not $PgBin) {
  Write-Host "Bij de installatie van PostgreSQL vraagt het installatieprogramma om een wachtwoord voor de gebruiker 'postgres'. Onthoud dit wachtwoord." -ForegroundColor Yellow
  Installeer-Met-Winget "PostgreSQL.PostgreSQL.16" "PostgreSQL 16"
  $PgBin = Zoek-PgBin
  if (-not $PgBin) { Fout "PostgreSQL is geinstalleerd maar psql.exe is niet gevonden. Start de computer opnieuw op en voer de installatie nogmaals uit." }
}
Write-Host "PostgreSQL gevonden in $PgBin"
$env:Path = "$PgBin;$env:Path"

Stap "Database aanmaken"
$EnvFile = Join-Path $Backend ".env"
if (Test-Path $EnvFile) {
  Write-Host "backend\.env bestaat al; database-instellingen blijven ongewijzigd."
} else {
  $PgPw = Read-Host "Wachtwoord van de PostgreSQL-beheerder 'postgres'" -AsSecureString
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($PgPw))
  $DbPw = Willekeurig 24
  $bestaat = & psql -U postgres -h localhost -tAc "SELECT 1 FROM pg_roles WHERE rolname='cleanoffice'"
  if ($LASTEXITCODE -ne 0) { Fout "Kan niet inloggen op PostgreSQL. Controleer het wachtwoord." }
  if ($bestaat -eq "1") { & psql -U postgres -h localhost -c "ALTER ROLE cleanoffice WITH LOGIN PASSWORD '$DbPw'" | Out-Null }
  else { & psql -U postgres -h localhost -c "CREATE ROLE cleanoffice WITH LOGIN PASSWORD '$DbPw'" | Out-Null }
  $db = & psql -U postgres -h localhost -tAc "SELECT 1 FROM pg_database WHERE datname='cleanoffice'"
  if ($db -ne "1") { & psql -U postgres -h localhost -c "CREATE DATABASE cleanoffice OWNER cleanoffice ENCODING 'UTF8'" | Out-Null }
  Remove-Item Env:\PGPASSWORD
  $inhoud = Get-Content (Join-Path $Backend ".env.example") -Raw
  $inhoud = $inhoud -replace "cleanoffice:WACHTWOORD@", "cleanoffice:$DbPw@"
  Set-Content -Path $EnvFile -Value $inhoud -Encoding UTF8
  Write-Host "Database 'cleanoffice' klaar; instellingen opgeslagen in backend\.env"
}

Stap "Python-omgeving en pakketten installeren"
Push-Location $Backend
if (-not (Test-Path ".venv")) { Invoke-Expression "$Py -m venv .venv" }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip --quiet
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt --quiet
if ($LASTEXITCODE -ne 0) { Fout "Installatie van Python-pakketten mislukt." }
Pop-Location

Stap "Webinterface installeren en bouwen (dit duurt enkele minuten)"
Push-Location $Frontend
& npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fout "npm ci mislukt." }
& npm run build
if ($LASTEXITCODE -ne 0) { Fout "Bouwen van de webinterface mislukt." }
Pop-Location

Stap "Database vullen en eerste beheerder aanmaken"
Push-Location $Backend
& .\.venv\Scripts\python.exe -c "from app.main import setup_database; setup_database()"
if ($LASTEXITCODE -ne 0) { Fout "Initialiseren van de database mislukt. Zie de melding hierboven." }
Pop-Location

Stap "Snelkoppeling op het bureaublad"
$Wsh = New-Object -ComObject WScript.Shell
$Lnk = $Wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "CLEAN AI OFFICE PRO.lnk"))
$Lnk.TargetPath = Join-Path $Root "Start CLEAN AI OFFICE PRO.bat"
$Lnk.WorkingDirectory = $Root
$Lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
$Lnk.Save()

Write-Host ""
Write-Host "Installatie voltooid." -ForegroundColor Green
$pwFile = Join-Path $Backend "data\EERSTE_WACHTWOORD.txt"
if (Test-Path $pwFile) { Write-Host "Uw eerste wachtwoord staat in: $pwFile" -ForegroundColor Yellow; Write-Host "Wijzig het direct na het inloggen (Instellingen -> Wachtwoord)." }
Write-Host "Start het programma via de snelkoppeling 'CLEAN AI OFFICE PRO' op het bureaublad."
Read-Host "Druk op Enter om af te sluiten"
