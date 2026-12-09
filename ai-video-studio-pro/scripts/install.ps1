# Install AI Video Studio Pro on Windows with Docker Desktop.
# Run from a clone of the repository in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\install.ps1 -Email you@example.com
param(
  [string]$Email = $env:AVS_ADMIN_EMAIL,
  [string]$Version = $(if ($env:AVS_VERSION) { $env:AVS_VERSION } else { "latest" }),
  [switch]$Build
)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop is not installed: https://docs.docker.com/desktop/setup/install/windows-install/"
}
docker compose version | Out-Null

function New-Secret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString("x2") })
}

if (Test-Path .env) {
  Write-Host "Keeping the existing .env."
} else {
  if (-not $Email) { $Email = Read-Host "Admin e-mail" }
  $secure = Read-Host "Admin password (10+ characters, upper and lower case, a digit)" -AsSecureString
  $Password = [System.Net.NetworkCredential]::new("", $secure).Password
  $envText = Get-Content .env.example -Raw
  $envText = $envText -replace "(?m)^AVS_SECRET_KEY=.*", "AVS_SECRET_KEY=$(New-Secret 32)"
  $envText = $envText -replace "(?m)^POSTGRES_PASSWORD=.*", "POSTGRES_PASSWORD=$(New-Secret 24)"
  $envText = $envText -replace "(?m)^AVS_BOOTSTRAP_ADMIN_EMAIL=.*", "AVS_BOOTSTRAP_ADMIN_EMAIL=$Email"
  $envText = $envText -replace "(?m)^AVS_BOOTSTRAP_ADMIN_PASSWORD=.*", "AVS_BOOTSTRAP_ADMIN_PASSWORD=$Password"
  $envText = $envText -replace "(?m)^AVS_VERSION=.*", "AVS_VERSION=$($Version.TrimStart('v'))"
  [System.IO.File]::WriteAllText("$PWD\.env", $envText)
  Write-Host "Wrote .env (keep it private)."
}

New-Item -ItemType Directory -Force -Path data\app, data\postgres, data\backups | Out-Null
if ($Build) { docker compose build } else { docker compose pull db api worker }
docker compose up -d

$port = ((Select-String -Path .env -Pattern "^AVS_PORT=(.*)$").Matches.Groups[1].Value)
if (-not $port) { $port = "8000" }
for ($i = 0; $i -lt 60; $i++) {
  try {
    Invoke-RestMethod "http://127.0.0.1:$port/api/health" | Out-Null
    Write-Host "AI Video Studio Pro is running at http://localhost:$port"
    Write-Host "Remove AVS_BOOTSTRAP_ADMIN_PASSWORD from .env once you have logged in."
    exit 0
  } catch { Start-Sleep -Seconds 3 }
}
throw "The app did not start. See: docker compose logs api"
