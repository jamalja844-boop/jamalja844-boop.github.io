# Toont het adres waarmee telefoons in hetzelfde netwerk deze computer bereiken.
param([int]$Port = @@PORT@@)
$ips = @(Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object { $_.IPv4Address.IPAddress })
if (-not $ips) { Write-Host "  Geen netwerkverbinding gevonden. Verbind deze computer met het netwerk en start opnieuw." -ForegroundColor Yellow }
foreach ($ip in $ips) { Write-Host "  http://${ip}:$Port" -ForegroundColor Green }
