# Clean AI Sales Agent - installeren, starten en bijwerken op Windows.
# Wordt aangeroepen door Installeren.bat, Starten.bat en Bijwerken.bat in de projectmap.
# Er gaat niets naar buiten zonder uw goedkeuring; dit script verstuurt zelf geen e-mail.
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('installeren', 'starten', 'bijwerken', 'agent')]
    [string]$Actie
)

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Root
$Venv = Join-Path $Root '.venv'
$Py = Join-Path $Venv 'Scripts\python.exe'
$Sellbird = Join-Path $Venv 'Scripts\sellbird.exe'

function Stap($tekst) { Write-Host "`n  $tekst" -ForegroundColor Cyan }
function Goed($tekst) { Write-Host "  OK  $tekst" -ForegroundColor Green }
function Let($tekst)  { Write-Host "  !   $tekst" -ForegroundColor Yellow }
function Stop-Met($tekst) { Write-Host "`n  FOUT: $tekst`n" -ForegroundColor Red; Read-Host '  Druk op Enter om te sluiten'; exit 1 }

function Zoek-Python {
    # Python 3.11 of nieuwer: eerst de py-launcher, dan python op het pad.
    foreach ($regel in @('py -3.13', 'py -3.12', 'py -3.11', 'python')) {
        $kandidaat = @($regel -split ' ')
        $exe = $kandidaat[0]; $arg = @($kandidaat | Select-Object -Skip 1)
        if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { continue }
        try {
            $v = & $exe @arg -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>$null
            if ($v -and [version]$v -ge [version]'3.11') { return , ($kandidaat) }
        } catch { }
    }
    return $null
}

function Installeren {
    Stap 'Clean AI Sales Agent installeren'
    $python = Zoek-Python
    if (-not $python) {
        Let 'Python 3.11 of nieuwer is niet gevonden.'
        if (Get-Command winget -ErrorAction SilentlyContinue) {
            $ja = Read-Host '  Python 3.12 nu installeren via winget (gratis, van python.org)? [j/n]'
            if ($ja -match '^[jJyY]') {
                winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements
                Let 'Sluit dit venster en start Installeren.bat opnieuw, zodat Python gevonden wordt.'
                Read-Host '  Druk op Enter om te sluiten'; exit 0
            }
        }
        Stop-Met 'Installeer Python 3.12 via https://www.python.org/downloads/ (vink "Add python.exe to PATH" aan) en start dit opnieuw.'
    }
    Goed ("Python gevonden: " + ($python -join ' '))

    if (-not (Test-Path $Py)) {
        Stap 'Eigen Python-omgeving maken (.venv)'
        $exe = $python[0]; $arg = @($python | Select-Object -Skip 1)
        & $exe @arg -m venv $Venv
        if ($LASTEXITCODE -ne 0) { Stop-Met 'De Python-omgeving kon niet worden gemaakt.' }
    }
    Stap 'Onderdelen installeren (dit duurt een paar minuten)'
    & $Py -m pip install --upgrade pip --quiet
    & $Py -m pip install -e . --quiet
    if ($LASTEXITCODE -ne 0) { Stop-Met 'Het installeren van de onderdelen is mislukt. Controleer uw internetverbinding.' }
    Goed 'Onderdelen geinstalleerd'

    if (-not (Test-Path (Join-Path $Root 'sellbird.local.yaml'))) {
        Copy-Item (Join-Path $Root 'config\clean.local.yaml') (Join-Path $Root 'sellbird.local.yaml')
        Goed 'Clean-instellingen klaargezet (sellbird.local.yaml)'
    } else { Goed 'Bestaande instellingen behouden (sellbird.local.yaml)' }
    if (-not (Test-Path (Join-Path $Root '.env'))) {
        Copy-Item (Join-Path $Root '.env.example') (Join-Path $Root '.env')
        Goed 'Leeg sleutelbestand .env aangemaakt (vul sleutels in via het dashboard)'
    }

    Stap 'Controle'
    & $Py -c 'import sellbird, sellbird_clean, openpyxl; from sellbird.config import load_config; load_config(); print("  OK  configuratie leesbaar")'
    if ($LASTEXITCODE -ne 0) { Stop-Met 'De controle is mislukt; zie de melding hierboven.' }

    if (Get-Command claude -ErrorAction SilentlyContinue) {
        Goed 'Claude Code gevonden (de AI-motor, via uw eigen Claude-abonnement)'
    } else {
        Let 'Claude Code is nog niet geinstalleerd. Dat is de AI-motor; hij gebruikt uw eigen Claude-abonnement.'
        Let 'Installeer Node.js (https://nodejs.org), open daarna een nieuw venster en voer uit:'
        Write-Host '        npm install -g @anthropic-ai/claude-code' -ForegroundColor White
        Write-Host '        claude login' -ForegroundColor White
    }

    try {
        $snelkoppeling = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Clean AI Sales Agent.lnk'
        $ws = New-Object -ComObject WScript.Shell
        $lnk = $ws.CreateShortcut($snelkoppeling)
        $lnk.TargetPath = Join-Path $Root 'Starten.bat'
        $lnk.WorkingDirectory = $Root
        $lnk.Description = 'Clean AI Sales Agent starten'
        $lnk.Save()
        Goed 'Snelkoppeling op het bureaublad gemaakt'
    } catch { Let 'Snelkoppeling maken lukte niet; start voortaan met Starten.bat.' }

    Write-Host "`n  Klaar. Start de agent met Starten.bat of de snelkoppeling op het bureaublad.`n" -ForegroundColor Green
    Read-Host '  Druk op Enter om te sluiten'
}

function Starten {
    if (-not (Test-Path $Sellbird)) { Stop-Met 'Nog niet geinstalleerd. Start eerst Installeren.bat.' }
    Stap 'Clean AI Sales Agent starten'
    # De agent (zoeken, schrijven, reacties lezen) draait in een eigen venster en
    # start zichzelf opnieuw na een storing. Er gaat niets weg zonder uw goedkeuring.
    Start-Process powershell -WindowStyle Minimized -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'clean.ps1'), '-Actie', 'agent')
    Goed 'Agent gestart (geminimaliseerd venster "Clean AI Sales Agent - motor")'

    # Het dashboard: de privelink wordt direct in de browser geopend en niet getoond.
    $url = (& $Sellbird dashboard --url 2>$null | Select-String -Pattern 'http://127\.0\.0\.1:\d+/#token=\S+' |
            ForEach-Object { $_.Matches[0].Value } | Select-Object -First 1)
    Start-Job -ScriptBlock { param($u) Start-Sleep 4; if ($u) { Start-Process $u } } -ArgumentList $url | Out-Null
    Goed 'Dashboard wordt geopend in uw browser. Laat dit venster open; sluiten = dashboard stoppen.'
    & $Sellbird dashboard
}

function Agent {
    $host.UI.RawUI.WindowTitle = 'Clean AI Sales Agent - motor'
    $wacht = 30
    while ($true) {
        $start = Get-Date
        & $Sellbird run
        # Draaide hij lang genoeg, dan was het een gewone stop of een losse storing.
        if (((Get-Date) - $start).TotalMinutes -gt 10) { $wacht = 30 } else { $wacht = [Math]::Min($wacht * 2, 900) }
        Write-Host "  De agent is gestopt. Nieuwe poging over $wacht seconden (sluit dit venster om te stoppen)." -ForegroundColor Yellow
        Start-Sleep -Seconds $wacht
    }
}

function Bijwerken {
    if (-not (Test-Path $Sellbird)) { Stop-Met 'Nog niet geinstalleerd. Start eerst Installeren.bat.' }
    Stap 'Eerst een back-up maken'
    & $Sellbird backup
    if ($LASTEXITCODE -ne 0) { Stop-Met 'Back-up mislukt; bijwerken afgebroken.' }
    if (Get-Command git -ErrorAction SilentlyContinue) {
        $repo = (& git -C $Root rev-parse --show-toplevel 2>$null)
        if ($repo) {
            Stap 'Nieuwste versie ophalen'
            & git -C $repo pull --ff-only
            if ($LASTEXITCODE -ne 0) { Stop-Met 'Ophalen mislukt (lokale wijzigingen?). Er is niets veranderd; uw back-up staat in data\backups.' }
        } else { Let 'Deze map is geen git-kopie; alleen de onderdelen worden bijgewerkt.' }
    } else { Let 'Git is niet geinstalleerd; alleen de onderdelen worden bijgewerkt.' }
    Stap 'Onderdelen bijwerken'
    & $Py -m pip install -e . --quiet
    if ($LASTEXITCODE -ne 0) { Stop-Met 'Bijwerken van de onderdelen mislukt. Herstel zo nodig met: sellbird backup --herstel <bestand>' }
    & $Py -c 'from sellbird.config import load_config; load_config(); print("  OK  configuratie leesbaar")'
    if ($LASTEXITCODE -ne 0) { Stop-Met 'Na het bijwerken is de configuratie niet leesbaar. Herstel met de back-up in data\backups.' }
    Write-Host "`n  Bijgewerkt. Start de agent opnieuw met Starten.bat.`n" -ForegroundColor Green
    Read-Host '  Druk op Enter om te sluiten'
}

switch ($Actie) {
    'installeren' { Installeren }
    'starten'     { Starten }
    'bijwerken'   { Bijwerken }
    'agent'       { Agent }
}
