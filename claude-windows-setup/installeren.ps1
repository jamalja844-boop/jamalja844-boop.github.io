# Controleert de computer, maakt een back-up, installeert ontbrekende programma's en start daarna bin\installeer.mjs.
# Geschikt voor Windows PowerShell 5.1 en PowerShell 7.
param(
    [switch]$AlleenControleren,
    [switch]$ZonderLogin,
    [switch]$ZonderFunctietest,
    [switch]$ZonderPython,
    [switch]$ZonderAfhankelijkheden
)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$opWindows = [Environment]::OSVersion.Platform -eq 'Win32NT'
if (-not $opWindows -and -not $env:CLEAN_SETUP_PWSH) { Write-Host 'Dit programma is bedoeld voor Windows.'; exit 1 }

function Toon([string]$Tekst) { Write-Host ''; Write-Host ('== ' + $Tekst + ' ==') }

function Vind-Programma([string]$Naam) {
    $alle = @(Get-Command $Naam -CommandType Application -ErrorAction SilentlyContinue)
    if ($opWindows) { $alle = @($alle | Where-Object { $_.Source -match '\.(exe|cmd|bat)$' }) }
    if ($alle.Count -gt 0) { return $alle[0].Source }
    if ($Naam -eq 'claude') {
        $eigen = Join-Path $HOME '.local\bin\claude.exe'
        if (Test-Path -LiteralPath $eigen) { return $eigen }
    }
    return $null
}

function Lees-Versie([string]$Naam, [string[]]$Argumenten = @('--version')) {
    $pad = Vind-Programma $Naam
    if (-not $pad) { return $null }
    $ErrorActionPreference = 'Continue'
    try { $uit = (& $pad @Argumenten 2>&1 | Out-String) } catch { return $null }
    if ($uit -match '(\d+\.\d+(\.\d+)*)') { return $Matches[1] }
    return $null
}

function Lees-Python {
    # De Microsoft Store zet een lege python.exe neer; die geeft geen versienummer.
    $v = Lees-Versie 'py' @('-3', '--version')
    if (-not $v) { $v = Lees-Versie 'python' }
    if (-not $v -and -not $opWindows) { $v = Lees-Versie 'python3' }
    return $v
}

function Ververs-Pad {
    if (-not $opWindows) { return }
    $delen = @($env:Path, [Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'))
    $env:Path = (($delen -join ';') -split ';' | Where-Object { $_ } | Select-Object -Unique) -join ';'
}

function Installeer-Winget([string]$Id) {
    $winget = Vind-Programma 'winget'
    if (-not $winget) { Write-Host '  winget ontbreekt. Installeer "App Installer" uit de Microsoft Store.'; return $false }
    Write-Host ('  ' + $Id + ' installeren via winget. Windows kan om toestemming vragen.')
    $ErrorActionPreference = 'Continue'
    & $winget install --id $Id --exact --source winget --silent --accept-package-agreements --accept-source-agreements | Out-Host
    $goed = $LASTEXITCODE -eq 0
    Ververs-Pad
    return $goed
}

# ---------- Controle ----------
Toon 'Computer controleren'
# Programma's die net zijn geinstalleerd staan soms nog niet in het zoekpad van dit venster.
Ververs-Pad
$systeem = 'Test op ' + [Environment]::OSVersion.VersionString
if ($opWindows) {
    $bouw = [Environment]::OSVersion.Version.Build
    $soort = 'Windows 10'
    if ($bouw -ge 22000) { $soort = 'Windows 11' }
    $systeem = $soort + ' (build ' + $bouw + ')'
    if ($bouw -lt 17763) { Write-Host '  Deze Windows-versie is te oud voor Claude Code (minimaal Windows 10 versie 1809).'; exit 1 }
}
Write-Host ('  Systeem     ' + $systeem)
Write-Host ('  PowerShell  ' + $PSVersionTable.PSVersion.ToString())

$onderdelen = @(
    @{ Naam = 'Claude Code'; Id = 'Anthropic.ClaudeCode'; Lees = { Lees-Versie 'claude' }; Verplicht = $true },
    @{ Naam = 'Node.js'; Id = 'OpenJS.NodeJS.LTS'; Lees = { Lees-Versie 'node' }; Verplicht = $true },
    @{ Naam = 'npm'; Id = ''; Lees = { Lees-Versie 'npm' }; Verplicht = $true },
    @{ Naam = 'Git'; Id = 'Git.Git'; Lees = { Lees-Versie 'git' }; Verplicht = $true },
    @{ Naam = 'Python'; Id = 'Python.Python.3.13'; Lees = { Lees-Python }; Verplicht = $false }
)
$programmas = @()
foreach ($o in $onderdelen) {
    $v = & $o.Lees
    $programmas += New-Object PSObject -Property @{ naam = $o.Naam; versie = $v; actie = '' }
    $tekst = 'ontbreekt'
    if ($v) { $tekst = $v }
    Write-Host ('  ' + $o.Naam.PadRight(12) + $tekst)
}

# ---------- Back-up: altijd voor de eerste wijziging ----------
$map = Join-Path $HOME '.claude'
$hoofdbestand = Join-Path $HOME '.claude.json'
if ($env:CLAUDE_CONFIG_DIR) { $map = $env:CLAUDE_CONFIG_DIR; $hoofdbestand = Join-Path $map '.claude.json' }
$backup = $null
if (-not $AlleenControleren) {
    Toon 'Back-up maken'
    $backup = Join-Path ($map.TrimEnd('\', '/') + '-backups') (Get-Date -Format 'yyyyMMdd-HHmmss')
    try {
        New-Item -ItemType Directory -Path $backup -Force | Out-Null
        $aantal = 0
        $bronnen = @($hoofdbestand)
        foreach ($r in @('settings.json', 'settings.local.json', 'CLAUDE.md', 'keybindings.json', 'plugins/installed_plugins.json', 'plugins/known_marketplaces.json', 'plugins/config.json', 'clean-setup/manifest.json')) { $bronnen += (Join-Path $map $r) }
        foreach ($bron in $bronnen) {
            if (-not (Test-Path -LiteralPath $bron)) { continue }
            $doel = Join-Path $backup (Split-Path $bron -Leaf)
            Copy-Item -LiteralPath $bron -Destination $doel -Force
            if ((Get-FileHash -LiteralPath $bron).Hash -ne (Get-FileHash -LiteralPath $doel).Hash) { throw ('Kopie wijkt af: ' + (Split-Path $bron -Leaf) + '. Sluit Claude Code en probeer opnieuw.') }
            $aantal++
        }
        $skills = Join-Path $map 'skills'
        if (Test-Path -LiteralPath $skills) { Copy-Item -LiteralPath $skills -Destination (Join-Path $backup 'skills') -Recurse -Force; $aantal++ }
        Write-Host ('  ' + $aantal + ' onderdeel/onderdelen veiliggesteld in ' + $backup)
    } catch {
        Write-Host ('  De back-up is mislukt: ' + $_.Exception.Message)
        Write-Host '  Er is niets gewijzigd.'
        exit 1
    }
}

# ---------- Ontbrekende programma's ----------
if (-not $AlleenControleren -and -not $ZonderAfhankelijkheden) {
    $eerste = $true
    for ($i = 0; $i -lt $onderdelen.Count; $i++) {
        $o = $onderdelen[$i]
        if ($o.Naam -eq 'Python' -and $ZonderPython) { continue }
        $huidig = & $o.Lees
        $teOud = $o.Naam -eq 'Node.js' -and $huidig -and [int]($huidig.Split('.')[0]) -lt 20
        if (($huidig -and -not $teOud) -or -not $o.Id) { $programmas[$i].versie = $huidig; continue }
        if ($eerste) { Toon 'Ontbrekende programma''s installeren'; $eerste = $false }
        if ($teOud) {
            Write-Host ('  Node.js ' + $huidig + ' is te oud; versie 20 of hoger is nodig.')
            if ((Read-Host '  Node.js bijwerken? Bestaande projecten gebruiken dan ook de nieuwe versie [J/N]') -notmatch '^[jJyY]') { continue }
        }
        [void](Installeer-Winget $o.Id)
        $programmas[$i].versie = & $o.Lees
        if ($programmas[$i].versie) { $programmas[$i].actie = 'nu geinstalleerd'; Write-Host ('  ' + $o.Naam + ' ' + $programmas[$i].versie + ' is klaar') }
        else { $programmas[$i].actie = 'installatie niet gelukt' }
    }
    $programmas[2].versie = Lees-Versie 'npm'
}
$missend = @()
for ($i = 0; $i -lt $onderdelen.Count; $i++) { if ($onderdelen[$i].Verplicht -and -not $programmas[$i].versie) { $missend += $onderdelen[$i].Naam } }
$node = Vind-Programma 'node'
if ($missend.Count -gt 0 -and (-not $AlleenControleren -or -not $node -or -not (Vind-Programma 'claude'))) {
    Write-Host ''
    Write-Host ('  Nog nodig: ' + ($missend -join ', ') + '. Sluit dit venster, open het opnieuw en start INSTALLEREN.cmd nog een keer.')
    Write-Host '  Lukt het dan niet, start de computer opnieuw op of installeer het onderdeel handmatig.'
    exit 1
}

# ---------- Browser voor Playwright ----------
if ($opWindows -and -not $AlleenControleren) {
    $chrome = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ } | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'Google\Chrome\Application\chrome.exe') }
    if (-not $chrome -and -not [Environment]::GetEnvironmentVariable('PLAYWRIGHT_MCP_BROWSER', 'User')) {
        [Environment]::SetEnvironmentVariable('PLAYWRIGHT_MCP_BROWSER', 'msedge', 'User')
        $env:PLAYWRIGHT_MCP_BROWSER = 'msedge'
        Write-Host '  Chrome ontbreekt: Playwright gebruikt Microsoft Edge.'
    }
}

# ---------- Hoofdprogramma ----------
$gegevens = New-Object PSObject -Property @{
    computer = @{ Systeem = $systeem; PowerShell = $PSVersionTable.PSVersion.ToString() }
    programmas = $programmas
    backup = $backup
}
$start = Join-Path ([IO.Path]::GetTempPath()) ('clean-start-' + [Guid]::NewGuid().ToString('N') + '.json')
[IO.File]::WriteAllText($start, ($gegevens | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
$argumenten = @((Join-Path (Join-Path $PSScriptRoot 'bin') 'installeer.mjs'), '--start', $start)
if ($AlleenControleren) { $argumenten += '--alleen-controleren' }
if ($ZonderLogin) { $argumenten += '--zonder-login' }
if ($ZonderFunctietest) { $argumenten += '--zonder-functietest' }
if ($ZonderPython) { $argumenten += '--zonder-python' }
$ErrorActionPreference = 'Continue'
& $node @argumenten
$resultaat = $LASTEXITCODE
Remove-Item -LiteralPath $start -Force -ErrorAction SilentlyContinue
exit $resultaat
