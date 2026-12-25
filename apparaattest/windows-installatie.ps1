# Installeert een programma echt, start het, logt in, werkt het bij (gegevens moeten blijven) en verwijdert het.
param([string]$Setup, [string]$Map, [string]$Installeren, [string]$Starten, [string]$Stoppen, [int]$Poort)
$ErrorActionPreference = "Stop"
$dir = "$env:LOCALAPPDATA\Programs\$Map"
$basis = "http://localhost:$Poort"
function Stap($t) { Write-Host "==> $t" }
function Batch($naam) { Start-Process cmd.exe -ArgumentList "/c `"`"$dir\$naam`"`"" -PassThru }
function Installeer {
  Start-Process (Resolve-Path $Setup).Path -ArgumentList "/S" -Wait
  if (-not (Test-Path "$dir\$Installeren")) { throw "Setup heeft geen bestanden geplaatst in $dir" }
  cmd /c "`"$dir\$Installeren`"" | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "$Installeren mislukt ($LASTEXITCODE)" }
}
function Start-Programma {
  Batch $Starten | Out-Null
  foreach ($i in 1..60) { try { return Invoke-RestMethod "$basis/api/health" -TimeoutSec 3 } catch { Start-Sleep 2 } }
  Get-ChildItem "$dir\backend\*\*.log" | ForEach-Object { Write-Host "--- $_"; Get-Content $_ -Tail 40 }
  throw "Het programma reageert niet op $basis"
}
function Login {
  $pw = Get-ChildItem "$dir\backend\*\EERSTE_WACHTWOORD.txt" | Select-Object -First 1 | Get-Content
  $wie = ($pw -match '^Gebruiker: ')[0] -replace '^Gebruiker: ', ''; $wat = ($pw -match '^Wachtwoord: ')[0] -replace '^Wachtwoord: ', ''
  $t = (Invoke-RestMethod "$basis/api/auth/login" -Method Post -Body @{username = $wie; password = $wat }).access_token
  if (-not $t) { throw "Inloggen mislukt" }
  return @{ Authorization = "Bearer $t" }
}

Stap "PostgreSQL starten (alleen op deze testcomputer)"
$svc = Get-Service postgresql* -ErrorAction SilentlyContinue | Select-Object -First 1
if ($svc) { Set-Service $svc.Name -StartupType Manual; Start-Service $svc.Name }

Stap "Installeren"; Installeer
$lnk = Get-ChildItem ([Environment]::GetFolderPath("Desktop")) -Filter "CLEAN*.lnk"
if (-not $lnk) { throw "Snelkoppeling op het bureaublad ontbreekt" }
Stap "Starten"; Start-Programma | ConvertTo-Json -Compress
$h = Login
if ((Invoke-WebRequest "$basis/login").Content -notmatch "Clean") { throw "Inlogpagina laadt niet" }
$u = Invoke-RestMethod "$basis/api/users" -Method Post -Headers $h -ContentType application/json -Body (@{email = "blijft@example.nl"; name = "Blijft Bestaan"; role = "administratie"; password = "Blijft-Bestaan-2026" } | ConvertTo-Json)
foreach ($f in "xlsx", "pdf") {
  $r = Invoke-WebRequest "$basis/api/klok/export?soort=$f&start=2026-12-01&end=2026-12-31" -Headers $h
  if ($r.RawContentLength -lt 1000) { throw "Export $f is leeg" }
  Write-Host "Uren als ${f}: $($r.RawContentLength) bytes"
}
Stap "Stoppen en over de bestaande versie heen installeren"
(Batch $Stoppen).WaitForExit(20000) | Out-Null; Start-Sleep 3
Installeer
Start-Programma | Out-Null
$h = Login
if (-not ((Invoke-RestMethod "$basis/api/users" -Headers $h) | Where-Object email -eq "blijft@example.nl")) { throw "Gegevens zijn verdwenen na bijwerken" }
Write-Host "Gegevens zijn behouden na bijwerken"
Stap "Stoppen en verwijderen"
(Batch $Stoppen).WaitForExit(20000) | Out-Null; Start-Sleep 3
Start-Process "$dir\Uninstall.exe" -ArgumentList "/S _?=$dir" -Wait
if (Test-Path "$dir\$Starten") { throw "Programma is niet verwijderd" }
if (-not (Get-ChildItem "$dir\backend" -Recurse -Filter "EERSTE_WACHTWOORD.txt" -ErrorAction SilentlyContinue)) { throw "Gegevens zijn verwijderd bij het verwijderen van het programma" }
Write-Host "OK: programma verwijderd, gegevens bewaard"
