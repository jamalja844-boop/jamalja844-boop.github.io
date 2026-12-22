# CLEAN RITTENREGISTRATIE PRO - installatie op Windows 10/11 (wordt gestart door de Setup of door "Installeren.bat").
# Bestaande instellingen (backend\.env) en gegevens (backend\data) worden nooit overschreven.
# Er wordt niets geinstalleerd zonder uw bevestiging, en er worden geen betaalde diensten gebruikt.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root "backend"
$Db = "clean_ritten"
$Port = 8130

function Stap($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Fout($t) { Write-Host "FOUT: $t" -ForegroundColor Red; Read-Host "Druk op Enter om af te sluiten"; exit 1 }
function Heeft($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Vernieuw-Path { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function Willekeurig($n) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }
function Zoek-PgBin {
  if (Heeft "psql") { return Split-Path -Parent (Get-Command psql).Source }
  $k = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue | Sort-Object { [int]($_.Name -replace '\D', '') } -Descending
  foreach ($d in $k) { $b = Join-Path $d.FullName "bin"; if (Test-Path (Join-Path $b "psql.exe")) { return $b } }
  return $null
}
function Installeer-Met-Winget($id, $naam, [switch]$MetVenster) {
  if (-not (Heeft "winget")) { Fout "$naam ontbreekt en winget is niet beschikbaar. Installeer $naam handmatig (zie docs\INSTALLATIE.md)." }
  $ok = Read-Host "$naam is niet gevonden. Nu gratis installeren via winget? (j/n)"
  if ($ok -ne "j") { Fout "$naam is vereist." }
  if ($MetVenster) { winget install --id $id -e --interactive --accept-package-agreements --accept-source-agreements }
  else { winget install --id $id -e --accept-package-agreements --accept-source-agreements }
  Vernieuw-Path
}

Write-Host "CLEAN RITTENREGISTRATIE PRO - installatie" -ForegroundColor Green
Write-Host "Clean Schoonmaakbedrijf B.V., Laan van Vollenhove 2081, 3706 GS Zeist"

Stap "Python controleren"
$Py = $null
if (Heeft "py") { try { $v = & py -3 --version 2>&1; if ($v -match "Python 3\.(1[1-9])") { $Py = "py -3" } } catch {} }
if (-not $Py -and (Heeft "python")) { $v = & python --version 2>&1; if ($v -match "Python 3\.(1[1-9])") { $Py = "python" } }
if (-not $Py) { Installeer-Met-Winget "Python.Python.3.12" "Python 3.12"; $Py = "py -3" }
Write-Host (Invoke-Expression "$Py --version")
Stap "Tesseract OCR controleren (voor foto-herkenning van km-stand, kenteken en bonnen)"
$Tess = Get-Command tesseract -ErrorAction SilentlyContinue
if (-not $Tess -and -not (Test-Path "C:\Program Files\Tesseract-OCR\tesseract.exe")) {
  Write-Host "Zonder Tesseract werkt alles behalve automatische tekstherkenning; u vult dan zelf in." -ForegroundColor Yellow
  $ok = Read-Host "Tesseract OCR (gratis, open source) nu installeren via winget? (j/n)"
  if ($ok -eq "j" -and (Heeft "winget")) { winget install --id UB-Mannheim.TesseractOCR -e --accept-package-agreements --accept-source-agreements }
}

Stap "PostgreSQL controleren"
$PgBin = Zoek-PgBin
if (-not $PgBin) {
  Write-Host "Het PostgreSQL-installatieprogramma vraagt om een wachtwoord voor de beheerder 'postgres'. Onthoud dit wachtwoord." -ForegroundColor Yellow
  # met venster: anders kiest de stille installatie zelf een wachtwoord dat de gebruiker niet kent
  Installeer-Met-Winget "PostgreSQL.PostgreSQL.16" "PostgreSQL 16" -MetVenster
  $PgBin = Zoek-PgBin
  if (-not $PgBin) { Fout "PostgreSQL is geinstalleerd, maar psql.exe is niet gevonden. Start de computer opnieuw op en voer de installatie nogmaals uit." }
}
Write-Host "PostgreSQL gevonden in $PgBin"
$env:Path = "$PgBin;$env:Path"

Stap "Eigen database '$Db' aanmaken"
$EnvFile = Join-Path $Backend ".env"
if (Test-Path $EnvFile) {
  Write-Host "backend\.env bestaat al: database-instellingen blijven ongewijzigd."
} else {
  if ($env:CLEAN_PG_SUPERPASS) { $env:PGPASSWORD = $env:CLEAN_PG_SUPERPASS } else {
    $PgPw = Read-Host "Wachtwoord van de PostgreSQL-beheerder 'postgres'" -AsSecureString
    $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($PgPw))
  }
  $DbPw = Willekeurig 28
  $bestaat = & psql -U postgres -h localhost -tAc "SELECT 1 FROM pg_roles WHERE rolname='$Db'"
  if ($LASTEXITCODE -ne 0) { Fout "Kan niet inloggen op PostgreSQL. Controleer het wachtwoord." }
  if ($bestaat -eq "1") { & psql -U postgres -h localhost -c "ALTER ROLE $Db WITH LOGIN PASSWORD '$DbPw'" | Out-Null }
  else { & psql -U postgres -h localhost -c "CREATE ROLE $Db WITH LOGIN PASSWORD '$DbPw'" | Out-Null }
  $d = & psql -U postgres -h localhost -tAc "SELECT 1 FROM pg_database WHERE datname='$Db'"
  if ($d -ne "1") { & psql -U postgres -h localhost -c "CREATE DATABASE $Db OWNER $Db ENCODING 'UTF8' TEMPLATE template0" | Out-Null }
  Remove-Item Env:\PGPASSWORD
  $inhoud = Get-Content (Join-Path $Backend ".env.example") -Raw
  $inhoud = $inhoud -replace "WACHTWOORD@", "$DbPw@"
  $inhoud = $inhoud -replace "http://localhost:$Port", "http://$($env:COMPUTERNAME.ToLower()):$Port"
  Set-Content -Path $EnvFile -Value $inhoud -Encoding UTF8
  Write-Host "Database '$Db' klaar; instellingen opgeslagen in backend\.env (alleen leesbaar voor deze gebruiker)."
  icacls $EnvFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
}

Stap "Python-omgeving en pakketten installeren (gratis, open source)"
Push-Location $Backend
if (-not (Test-Path ".venv")) { Invoke-Expression "$Py -m venv .venv" }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip --quiet
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt --quiet
if ($LASTEXITCODE -ne 0) { Pop-Location; Fout "Installatie van Python-pakketten mislukt." }

Stap "Tabellen aanmaken en eerste eigenaar instellen"
& .\.venv\Scripts\python.exe -m app.manage init-db
if ($LASTEXITCODE -ne 0) { Pop-Location; Fout "Database-initialisatie mislukt." }
Pop-Location
if (-not (Test-Path (Join-Path $Backend "web\index.html"))) {
  Write-Host "Let op: de webinterface (backend\web) ontbreekt. Gebruik de Setup.exe of bouw deze met 'npm run build' in de map web." -ForegroundColor Yellow
}

$Eerste = Join-Path $Backend "data\EERSTE_WACHTWOORD.txt"
Write-Host ""
Write-Host "Installatie voltooid." -ForegroundColor Green
Write-Host "Start het programma met 'Start CLEAN RITTENREGISTRATIE PRO' (bureaublad of startmenu) en open http://localhost:$Port"
if (Test-Path $Eerste) { Write-Host "Eerste aanmelding: zie $Eerste (verwijder dit bestand na de eerste aanmelding)." -ForegroundColor Yellow }
Write-Host "Serveradres voor de telefoon-app (zelfde netwerk; Windows vraagt bij de eerste start eenmalig om de firewall toe te staan):"
& (Join-Path $PSScriptRoot "serveradres.ps1") -Port $Port
if (-not $env:CLEAN_UNATTENDED) { Read-Host "Druk op Enter om af te sluiten" }
