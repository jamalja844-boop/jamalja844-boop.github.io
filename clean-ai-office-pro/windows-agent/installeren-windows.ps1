# Installeert het hulpprogramma voor Windows-programma's op Windows Server 2019 of nieuwer. Opnieuw uitvoeren werkt het bij.
# Meld u eerst aan als de gebruiker waaronder de programma's moeten draaien (een beheerder) en start PowerShell als administrator:
#   powershell -ExecutionPolicy Bypass -File installeren-windows.ps1 -TightVnc C:\pad\naar\tightvnc.msi
param([Parameter(Mandatory = $true)][string]$TightVnc)
$ErrorActionPreference = "Stop"
$Data = "C:\CleanWinApps"
$App = "C:\Program Files\CleanWinApps"
$Taak = "Clean Business Pro - Windows-programma's"
function Stop-Met($t) { Write-Host "FOUT: $t" -ForegroundColor Red; exit 1 }

$ik = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]$ik).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Stop-Met "Start PowerShell als administrator." }
if (-not (Test-Path $TightVnc)) { Stop-Met "TightVNC-installatiebestand niet gevonden: $TightVnc" }
$handtekening = Get-AuthenticodeSignature $TightVnc
if ($handtekening.Status -ne "Valid" -or $handtekening.SignerCertificate.Subject -notmatch "GlavSoft") { Stop-Met "Dit is geen origineel TightVNC-bestand. Download het van www.tightvnc.com." }
$py = $null
foreach ($v in "3.14", "3.13", "3.12", "3.11") {
  if (Get-Command py -ErrorAction SilentlyContinue) { $p = & py "-$v" -c "import sys; print(sys.executable)" 2>$null; if ($LASTEXITCODE -eq 0) { $py = $p; break } }
}
if (-not $py) { Stop-Met "Installeer eerst Python 3.12 (64-bits) van python.org, met de optie 'py launcher'." }

Write-Host "==> Bestanden plaatsen"
if (Get-ScheduledTask -TaskName $Taak -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $Taak }
New-Item -ItemType Directory -Force $App, $Data | Out-Null
# Alleen beheerders, Windows zelf en deze gebruiker mogen bij de sleutels (SID's, want groepsnamen verschillen per taal)
& icacls $Data /inheritance:r /grant "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*$($ik.User.Value):(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Met "De map $Data kon niet worden afgeschermd." }
Copy-Item "$PSScriptRoot\agent.py", "$PSScriptRoot\requirements.txt" $App -Force
& $py -m venv "$App\venv"
& "$App\venv\Scripts\python.exe" -m pip install -q -r "$App\requirements.txt"
if ($LASTEXITCODE -ne 0) { Stop-Met "De onderdelen van het hulpprogramma konden niet worden geinstalleerd." }

Write-Host "==> Schermverbinding installeren (alleen bereikbaar op deze server zelf)"
$vncFile = "$Data\vnc.txt"
if (-not (Test-Path $vncFile)) {
  $b = New-Object byte[] 4; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  [IO.File]::WriteAllText($vncFile, (($b | ForEach-Object { $_.ToString("x2") }) -join ""))
}
$vnc = [IO.File]::ReadAllText($vncFile).Trim()
$opties = @("/i", "`"$TightVnc`"", "/quiet", "/norestart", "ADDLOCAL=Server", "SET_USEVNCAUTHENTICATION=1", "VALUE_OF_USEVNCAUTHENTICATION=1", "SET_PASSWORD=1", "VALUE_OF_PASSWORD=$vnc",
  "SET_ALLOWLOOPBACK=1", "VALUE_OF_ALLOWLOOPBACK=1", "SET_LOOPBACKONLY=1", "VALUE_OF_LOOPBACKONLY=1", "SET_ACCEPTHTTPCONNECTIONS=1", "VALUE_OF_ACCEPTHTTPCONNECTIONS=0")
$r = Start-Process msiexec.exe -ArgumentList $opties -Wait -PassThru
if ($r.ExitCode -notin 0, 3010) { Stop-Met "TightVNC installeren is mislukt (code $($r.ExitCode))." }
# Niet vertrouwen op de installatieopties: controleren wat er werkelijk is ingesteld
$reg = Get-ItemProperty "HKLM:\SOFTWARE\TightVNC\Server" -ErrorAction SilentlyContinue
if (-not $reg -or $reg.LoopbackOnly -ne 1 -or $reg.UseVncAuthentication -ne 1 -or -not $reg.Password) {
  Stop-Service tvnserver -Force -ErrorAction SilentlyContinue
  Stop-Met "TightVNC is niet veilig ingesteld en is daarom gestopt. Stel in TightVNC Server in: wachtwoord uit $vncFile en 'Allow only loopback connections'. Voer dit script daarna opnieuw uit."
}
Restart-Service tvnserver
Start-Sleep 3
$open = Get-NetTCPConnection -State Listen -LocalPort 5900 -ErrorAction SilentlyContinue
if (-not $open) { Stop-Met "De schermverbinding start niet." }
if ($open | Where-Object { $_.LocalAddress -notin "127.0.0.1", "::1" }) { Stop-Service tvnserver -Force; Stop-Met "De schermverbinding was van buitenaf bereikbaar en is gestopt." }

Write-Host "==> Automatisch starten instellen"
$actie = New-ScheduledTaskAction -Execute "$App\venv\Scripts\pythonw.exe" -Argument "`"$App\agent.py`"" -WorkingDirectory $App
$bij = New-ScheduledTaskTrigger -AtLogOn -User $ik.Name
$wie = New-ScheduledTaskPrincipal -UserId $ik.Name -LogonType Interactive -RunLevel Highest
$hoe = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $Taak -Action $actie -Trigger $bij -Principal $wie -Settings $hoe -Force | Out-Null
Start-ScheduledTask -TaskName $Taak
$ok = $false
for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
  Start-Sleep 1
  try { Invoke-RestMethod "http://127.0.0.1:8770/status" -Headers @{ "X-Agent-Token" = [IO.File]::ReadAllText("$Data\token.txt").Trim() } -TimeoutSec 5 | Out-Null; $ok = $true } catch { }
}
if (-not $ok) { Stop-Met "Het hulpprogramma start niet. Bekijk $Data\fouten.txt" }

Write-Host ""
Write-Host "Klaar. Vul dit in op het dashboard bij Windows-programma's:" -ForegroundColor Green
Write-Host "  Adres:   http://localhost:8770  (staat het dashboard op een andere server, zie docs\WINDOWS-PROGRAMMAS.md)"
Write-Host "  Sleutel: $([IO.File]::ReadAllText("$Data\token.txt").Trim())"
Write-Host "Deel de sleutel met niemand."
if ((Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon").AutoAdminLogon -ne "1") {
  Write-Host "LET OP: stel nog automatisch aanmelden in met Autologon van Microsoft. Zonder dat starten programma's pas nadat iemand zich aanmeldt." -ForegroundColor Yellow
}
