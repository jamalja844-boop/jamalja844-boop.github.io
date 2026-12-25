; CleanBusinessPRO_Setup.exe - installatieprogramma voor Windows 10/11
; Bouwen: makensis /DVERSION=1.6.0 /DSRC=<map met programmabestanden> /DCONNECTOR=<pad naar CleanAIConnector.exe> CleanBusinessPRO.nsi
;
; - Installeert per gebruiker (geen beheerdersrechten nodig) in %LOCALAPPDATA%\Programs\CleanBusinessPRO.
; - Behoudt bestaande software en instellingen: backend\.env, backend\data (database-instellingen, documenten,
;   back-ups) en de gegevens van CleanAIConnector worden nooit overschreven of verwijderd.
; - MCP-configuratie voor Codex / Claude Code / Claude Desktop wordt ALLEEN toegevoegd als u het vakje aanvinkt
;   (standaard uit). Er wordt dan uitsluitend het eigen item 'clean_business' toegevoegd, met reservekopie.

Unicode true
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.6.0"
!endif
!ifndef SRC
  !define SRC "..\build\app"
!endif
; Zonder /DCONNECTOR wordt het onderdeel CleanAIConnector weggelaten (de .exe is alleen op Windows te bouwen).
!ifndef OUTFILE
  !define OUTFILE "CleanBusinessPRO_Setup.exe"
!endif

Name "CLEAN BUSINESS PRO"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\CleanBusinessPRO"
InstallDirRegKey HKCU "Software\CleanBusinessPRO" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Clean Schoonmaakbedrijf B.V."
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "CLEAN BUSINESS PRO"
VIAddVersionKey "CompanyName" "Clean Schoonmaakbedrijf B.V."
VIAddVersionKey "FileDescription" "CLEAN BUSINESS PRO installatie"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Clean Schoonmaakbedrijf B.V."

!define MUI_ICON "..\branding\app.ico"
!define MUI_UNICON "..\branding\app.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "CLEAN BUSINESS PRO installeren"
!define MUI_WELCOMEPAGE_TEXT "Dit installeert CLEAN BUSINESS PRO op deze pc.$\r$\n$\r$\nBestaande instellingen, de database en documenten blijven behouden.$\r$\n$\r$\nEr is geen OpenAI- of Anthropic-API-sleutel nodig: u gebruikt uw eigen abonnement in de officiële apps."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!ifdef CONNECTOR
Page custom AiPage AiPageLeave
!endif
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "De installatie is voltooid.$\r$\n$\r$\nHeeft u CLEAN BUSINESS PRO geselecteerd, dan is zojuist het installatievenster voor database en webinterface gestart. Volg de stappen in dat venster.$\r$\n$\r$\nAI-koppelingen beheert u daarna in het programma onder Beheer > AI-koppelingen."
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Dutch"

!ifdef CONNECTOR
Var Dlg
Var hServer
Var hCode
Var hMcp
Var Server
Var Code
Var Mcp
!endif

Section "CLEAN BUSINESS PRO (server en webinterface)" SecApp
  ${If} ${FileExists} "$INSTDIR\Stop CLEAN AI OFFICE PRO.bat"
    nsExec::Exec '"$SYSDIR\cmd.exe" /c "$INSTDIR\Stop CLEAN AI OFFICE PRO.bat"'
    Pop $0
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; Programmabestanden. backend\.env en backend\data zitten niet in het pakket en blijven dus onaangeroerd.
  File /r /x ".venv" /x "node_modules" /x ".next" /x "data" /x ".env" /x "__pycache__" "${SRC}\*.*"
  WriteRegStr HKCU "Software\CleanBusinessPRO" "InstallDir" "$INSTDIR"
  CreateShortCut "$DESKTOP\CLEAN BUSINESS PRO.lnk" "$INSTDIR\Start CLEAN AI OFFICE PRO.bat" "" "$INSTDIR\branding\app.ico"
  CreateDirectory "$SMPROGRAMS\CLEAN BUSINESS PRO"
  CreateShortCut "$SMPROGRAMS\CLEAN BUSINESS PRO\CLEAN BUSINESS PRO starten.lnk" "$INSTDIR\Start CLEAN AI OFFICE PRO.bat" "" "$INSTDIR\branding\app.ico"
  CreateShortCut "$SMPROGRAMS\CLEAN BUSINESS PRO\CLEAN BUSINESS PRO stoppen.lnk" "$INSTDIR\Stop CLEAN AI OFFICE PRO.bat"
  ; Database, Python-pakketten en webinterface: het bestaande, interactieve installatiescript (vraagt zelf om bevestiging)
  IfSilent +2
  Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\scripts\installeren.ps1"'
SectionEnd

!ifdef CONNECTOR
Section "CleanAIConnector (AI op deze pc)" SecConn
  SetOutPath "$INSTDIR\connector"
  File "${CONNECTOR}"
  WriteRegStr HKCU "Software\CleanBusinessPRO" "Connector" "$INSTDIR\connector\CleanAIConnector.exe"
  CreateDirectory "$SMPROGRAMS\CLEAN BUSINESS PRO"
  CreateShortCut "$SMPROGRAMS\CLEAN BUSINESS PRO\CleanAIConnector.lnk" "$INSTDIR\connector\CleanAIConnector.exe" "run" "" 0 SW_SHOWMINIMIZED
  ; Automatisch starten bij aanmelden (geminimaliseerd venster; alleen uitgaande verbindingen)
  CreateShortCut "$SMSTARTUP\CleanAIConnector.lnk" "$INSTDIR\connector\CleanAIConnector.exe" "run" "" 0 SW_SHOWMINIMIZED
  ${If} $Code != ""
    DetailPrint "Pc koppelen met $Server ..."
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" pair --server "$Server" --code "$Code"'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_ICONEXCLAMATION "Koppelen is niet gelukt (code verlopen of server niet bereikbaar). U kunt later koppelen via het startmenu of met:$\r$\nCleanAIConnector pair --server <adres> --code <koppelcode>"
    ${EndIf}
  ${EndIf}
  ${If} $Mcp == ${BST_CHECKED}
    DetailPrint "MCP-configuratie toevoegen (alleen item clean_business, met reservekopie) ..."
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp install codex --yes'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp install claude-code --yes'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp install claude-desktop --yes'
    Pop $0
  ${EndIf}
  Exec '"$INSTDIR\connector\CleanAIConnector.exe" run'
SectionEnd
!endif

Section "-Verwijderprogramma"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO" "DisplayName" "CLEAN BUSINESS PRO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO" "Publisher" "Clean Schoonmaakbedrijf B.V."
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO" "NoModify" 1
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "De bedrijfssoftware: database, server en webinterface. Kies dit op de computer die als kantoorserver dient."
!ifdef CONNECTOR
  !insertmacro MUI_DESCRIPTION_TEXT ${SecConn} "Lokale koppeling met Codex (ChatGPT-account), Claude Desktop / Claude Code (MCP) en Ollama. Alleen uitgaande verbindingen."
!endif
!insertmacro MUI_FUNCTION_DESCRIPTION_END

!ifdef CONNECTOR
Function AiPage
  ${IfNot} ${SectionIsSelected} ${SecConn}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "AI-koppeling" "Optioneel: koppel deze pc direct en geef toestemming voor de MCP-configuratie"
  nsDialogs::Create 1018
  Pop $Dlg
  ${NSD_CreateLabel} 0 0 100% 22u "Maak in CLEAN BUSINESS PRO onder Beheer > AI-koppelingen een koppelcode en vul die hier in. Leeg laten = later koppelen."
  Pop $0
  ${NSD_CreateLabel} 0 26u 30% 12u "Serveradres:"
  Pop $0
  ${NSD_CreateText} 32% 24u 68% 12u "http://localhost:8000"
  Pop $hServer
  ${NSD_CreateLabel} 0 44u 30% 12u "Koppelcode:"
  Pop $0
  ${NSD_CreateText} 32% 42u 40% 12u ""
  Pop $hCode
  ${NSD_CreateCheckbox} 0 66u 100% 24u "Ik geef toestemming om de Clean Business MCP Server toe te voegen aan de gevonden AI-apps (Codex, Claude Code, Claude Desktop). Alleen het item 'clean_business' wordt toegevoegd; overige instellingen blijven ongewijzigd."
  Pop $hMcp
  ${NSD_SetState} $hMcp ${BST_UNCHECKED}
  ${NSD_CreateLabel} 0 96u 100% 40u "Er worden geen wachtwoorden, cookies of tokens van ChatGPT, Codex of Claude gelezen. Codex meldt u aan met uw eigen ChatGPT-account via de knop 'Verbinden met Codex' in het programma (officiële aanmelding van OpenAI)."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function AiPageLeave
  ${NSD_GetText} $hServer $Server
  ${NSD_GetText} $hCode $Code
  ${NSD_GetState} $hMcp $Mcp
FunctionEnd
!endif

Section "Uninstall"
  ; Alleen eigen items: MCP-item 'clean_business' (met reservekopie) en de koppelsleutel van deze pc.
  ${If} ${FileExists} "$INSTDIR\connector\CleanAIConnector.exe"
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp uninstall codex --yes'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp uninstall claude-code --yes'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" mcp uninstall claude-desktop --yes'
    Pop $0
    nsExec::ExecToLog '"$INSTDIR\connector\CleanAIConnector.exe" unpair'
    Pop $0
  ${EndIf}
  Delete "$SMSTARTUP\CleanAIConnector.lnk"
  Delete "$DESKTOP\CLEAN BUSINESS PRO.lnk"
  RMDir /r "$SMPROGRAMS\CLEAN BUSINESS PRO"
  RMDir /r "$INSTDIR\connector"
  RMDir /r "$INSTDIR\frontend"
  RMDir /r "$INSTDIR\mobile"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\branding"
  RMDir /r "$INSTDIR\scripts"
  ; backend: programmacode weg, maar .env en data (database-instellingen, documenten, back-ups) blijven staan
  RMDir /r "$INSTDIR\backend\app"
  RMDir /r "$INSTDIR\backend\.venv"
  RMDir /r "$INSTDIR\backend\tests"
  Delete "$INSTDIR\*.bat"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanBusinessPRO"
  DeleteRegKey HKCU "Software\CleanBusinessPRO"
  MessageBox MB_ICONINFORMATION "CLEAN BUSINESS PRO is verwijderd. Uw database en de map $INSTDIR\backend\data (documenten, back-ups, .env) zijn bewaard." /SD IDOK
SectionEnd
