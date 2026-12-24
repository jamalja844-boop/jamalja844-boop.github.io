# Controleert of deze Windows-server geschikt is voor het hulpprogramma. Wijzigt niets.
$os = Get-CimInstance Win32_OperatingSystem
$pc = Get-CimInstance Win32_ComputerSystem
$ram = [math]::Round($pc.TotalPhysicalMemory / 1GB)
$vrij = [math]::Round((Get-PSDrive C).Free / 1GB)
$licentie = Get-CimInstance SoftwareLicensingProduct -Filter "PartialProductKey IS NOT NULL AND ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f'" | Select-Object -First 1
$server = $os.ProductType -ne 1
Write-Host "Systeem:      $($os.Caption) ($($os.OSArchitecture), build $($os.BuildNumber))"
Write-Host "Processor:    $($pc.NumberOfLogicalProcessors) kernen"
Write-Host "Geheugen:     $ram GB"
Write-Host "Vrije opslag: $vrij GB"
Write-Host "Geactiveerd:  $(if ($licentie.LicenseStatus -eq 1) { 'ja' } else { 'nee' })"
Write-Host "Bureaublad:   $(if (Test-Path "$env:windir\explorer.exe") { 'ja' } else { 'nee (Server Core)' })"
Write-Host ""
Write-Host "Oordeel:"
if (-not (Test-Path "$env:windir\explorer.exe")) { Write-Host "- NIET GESCHIKT: installeer Windows Server met Desktop Experience." }
elseif ($os.BuildNumber -lt 17763) { Write-Host "- Te oud: neem Windows Server 2019 of nieuwer." }
else { Write-Host "- Windows-programma's werken hier rechtstreeks. Ga verder met installeren-windows.ps1." }
if (-not $server) { Write-Host "- Dit is geen serverversie. Vraag uw provider of deze licentie op een VPS is toegestaan." }
if ($licentie.LicenseStatus -ne 1) { Write-Host "- Windows is niet geactiveerd. Regel dit met uw provider." }
if ($ram -lt 4) { Write-Host "- Te weinig geheugen: neem minstens 4 GB, liever 8 GB." }
if ($vrij -lt 20) { Write-Host "- Te weinig vrije opslag: houd minstens 20 GB vrij." }
