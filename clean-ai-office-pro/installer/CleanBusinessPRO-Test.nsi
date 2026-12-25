; CleanBusinessPRO_Test_Setup.exe - TESTOMGEVING voor Windows 10/11, naast de bestaande installatie.
; Bouwen: makensis /DVERSION=1.5.2 /DSRC=<map met programmabestanden, inclusief connector> CleanBusinessPRO-Test.nsi
; Eigen map, register, snelkoppelingen, database (SQLite), poorten (3100/8100) en AI-koppeling.
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!ifndef VERSION
  !define VERSION "1.5.2"
!endif
!ifndef SRC
  !define SRC "..\build\proef"
!endif
!ifndef OUTFILE
  !define OUTFILE "CleanBusinessPRO_Test_Setup.exe"
!endif
!define NAAM "CLEAN BUSINESS PRO - TESTOMGEVING"
!define SLEUTEL "CleanBusinessPRO-Test"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SLEUTEL}"

Name "${NAAM}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${SLEUTEL}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Clean Schoonmaakbedrijf B.V."
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAAM}"
VIAddVersionKey "CompanyName" "Clean Schoonmaakbedrijf B.V."
VIAddVersionKey "FileDescription" "${NAAM} installatie"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Clean Schoonmaakbedrijf B.V."

!define MUI_ICON "..\branding\app.ico"
!define MUI_UNICON "..\branding\app.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Testomgeving installeren"
!define MUI_WELCOMEPAGE_TEXT "Dit installeert een afzonderlijke testomgeving van CLEAN BUSINESS PRO met het AI-team en fictieve gegevens.$\r$\n$\r$\nUw bestaande CLEAN BUSINESS PRO en database worden niet gebruikt en niet gewijzigd. Vanuit de testomgeving kan niets echt worden verstuurd.$\r$\n$\r$\nNodig: internet tijdens de installatie. Python en Node.js worden zo nodig, na uw akkoord, gratis geïnstalleerd."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "De bestanden staan klaar. Er is een tweede venster geopend dat de testomgeving afbouwt; dat duurt enkele minuten.$\r$\n$\r$\nStart daarna via de snelkoppeling op het bureaublad. Uw inloggegevens staan in dat venster."
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Dutch"

Section "Testomgeving"
  ${If} ${FileExists} "$INSTDIR\TESTOMGEVING stoppen.bat"
    nsExec::Exec '"$SYSDIR\cmd.exe" /c "$INSTDIR\TESTOMGEVING stoppen.bat"'
    Pop $0
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${NAAM}.lnk" "$INSTDIR\TESTOMGEVING starten.bat" "" "$INSTDIR\branding\app.ico"
  CreateDirectory "$SMPROGRAMS\${NAAM}"
  CreateShortCut "$SMPROGRAMS\${NAAM}\Starten.lnk" "$INSTDIR\TESTOMGEVING starten.bat" "" "$INSTDIR\branding\app.ico"
  CreateShortCut "$SMPROGRAMS\${NAAM}\Stoppen.lnk" "$INSTDIR\TESTOMGEVING stoppen.bat"
  CreateShortCut "$SMPROGRAMS\${NAAM}\AI-koppeling.lnk" "$INSTDIR\TESTOMGEVING AI-koppeling.bat"
  CreateShortCut "$SMPROGRAMS\${NAAM}\Handleiding.lnk" "$SYSDIR\notepad.exe" "$INSTDIR\docs\TESTOMGEVING.md"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${NAAM}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "Clean Schoonmaakbedrijf B.V."
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  IfSilent +2
  Exec '"$SYSDIR\cmd.exe" /c ""$INSTDIR\TESTOMGEVING installeren.bat""'
SectionEnd

Section "Uninstall"
  nsExec::Exec '"$SYSDIR\cmd.exe" /c "$INSTDIR\TESTOMGEVING stoppen.bat"'
  Pop $0
  StrCpy $1 "$INSTDIR\backend\.venv-proef\Scripts\python.exe"
  ${If} ${FileExists} "$1"
    ; Alleen het eigen MCP-item 'clean_business_test' en de testkoppelsleutel
    nsExec::Exec '"$1" -m cleanbusiness --test mcp uninstall codex --yes'
    Pop $0
    nsExec::Exec '"$1" -m cleanbusiness --test mcp uninstall claude-code --yes'
    Pop $0
    nsExec::Exec '"$1" -m cleanbusiness --test mcp uninstall claude-desktop --yes'
    Pop $0
    nsExec::Exec '"$1" -m cleanbusiness --test unpair'
    Pop $0
  ${EndIf}
  Delete "$DESKTOP\${NAAM}.lnk"
  RMDir /r "$SMPROGRAMS\${NAAM}"
  RMDir /r "$INSTDIR\frontend"
  RMDir /r "$INSTDIR\connector"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\branding"
  RMDir /r "$INSTDIR\backend\app"
  RMDir /r "$INSTDIR\backend\tests"
  RMDir /r "$INSTDIR\backend\.venv-proef"
  MessageBox MB_YESNO|MB_ICONQUESTION "Ook de testgegevens (database en documenten van de testomgeving) verwijderen?" /SD IDNO IDNO bewaren
    RMDir /r "$INSTDIR\backend\proefdata"
    RMDir /r "$INSTDIR\backend"
  bewaren:
  Delete "$INSTDIR\*.bat"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
SectionEnd
