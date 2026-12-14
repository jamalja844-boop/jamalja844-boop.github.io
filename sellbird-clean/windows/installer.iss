; Inno Setup-script: maakt CleanSales-Setup.exe
#define AppName "Clean Sales"
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{6C1E2A57-8D3B-4E0F-9A61-C1EA5A1E2081}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Clean Schoonmaakbedrijf B.V.
AppPublisherURL=https://www.cleanschoonmaakbedrijf.nl
AppSupportPhone=030-2378037
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=Output
OutputBaseFilename=CleanSales-Setup
SetupIconFile=clean-sales.ico
UninstallDisplayIcon={app}\Clean Sales.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=LICENSE.txt

[Languages]
Name: "dutch"; MessagesFile: "compiler:Languages\Dutch.isl"

[Tasks]
Name: "desktopicon"; Description: "Snelkoppeling op het bureaublad"; GroupDescription: "Extra:"

[Files]
Source: "dist\Clean Sales\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\Clean Sales.exe"
Name: "{group}\{#AppName} verwijderen"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\Clean Sales.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Clean Sales.exe"; Description: "Clean Sales nu starten"; Flags: nowait postinstall skipifsilent

; Gegevens in %LOCALAPPDATA%\CleanSales blijven bewust staan bij verwijderen.
