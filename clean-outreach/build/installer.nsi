; Clean Outreach — Windows-installer (NSIS 3, Modern UI 2)
; Bouwen: makensis build/installer.nsi   (vanuit de map clean-outreach)

Unicode true
SetCompressor /SOLID lzma

!define APPNAME     "Clean Outreach"
!define COMPANY     "Clean Schoonmaakbedrijf B.V."
!define EXENAME     "CleanOutreach.exe"
!define REGKEY      "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanOutreach"
!ifndef VERSION
  !define VERSION   "1.0.0"
!endif

Name "${APPNAME}"
OutFile "..\dist\CleanOutreach-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\CleanOutreach"
InstallDirRegKey HKCU "Software\CleanOutreach" "InstallDir"
RequestExecutionLevel user          ; geen beheerdersrechten nodig
BrandingText "${COMPANY} · 030-2378037"
ShowInstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1043 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1043 "CompanyName" "${COMPANY}"
VIAddVersionKey /LANG=1043 "FileDescription" "${APPNAME} installatie"
VIAddVersionKey /LANG=1043 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1043 "LegalCopyright" "© ${COMPANY}"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON   "out\icon.ico"
!define MUI_UNICON "out\icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "out\header.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "out\header.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "out\side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "out\side.bmp"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC

!define MUI_WELCOMEPAGE_TITLE "Welkom bij ${APPNAME}"
!define MUI_WELCOMEPAGE_TEXT "Deze wizard installeert ${APPNAME} van ${COMPANY}.$\r$\n$\r$\nClean Outreach zoekt zakelijke klanten, leest hun website, schrijft persoonlijke e-mails en verstuurt alleen na jouw akkoord.$\r$\n$\r$\nDe app werkt via Claude Code met je Claude Pro- of Max-abonnement. Je hebt geen API key nodig.$\r$\n$\r$\nKlik op Volgende om verder te gaan."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "${APPNAME} is geïnstalleerd"
!define MUI_FINISHPAGE_TEXT "Nog één stap: log één keer in bij Claude Code.$\r$\nOpen PowerShell, typ  claude  en kies 'Claude account with subscription'.$\r$\n$\r$\nDaarna start je Clean Outreach via het bureaublad of het Startmenu."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "Clean Outreach nu starten"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\LEESMIJ.txt"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Handleiding openen"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Dutch"

Section "Clean Outreach (vereist)" SecApp
  SectionIn RO
  nsExec::Exec 'taskkill /F /IM ${EXENAME}'   ; draaiende versie sluiten bij update
  Sleep 500
  SetOutPath "$INSTDIR"
  File "..\dist\${EXENAME}"
  File "out\icon.ico"
  File /oname=LEESMIJ.txt "..\README.md"

  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\icon.ico" 0
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Handleiding.lnk" "$INSTDIR\LEESMIJ.txt"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} verwijderen.lnk" "$INSTDIR\Verwijderen.exe"

  WriteUninstaller "$INSTDIR\Verwijderen.exe"
  WriteRegStr HKCU "Software\CleanOutreach" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "${COMPANY}"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "URLInfoAbout" "https://www.cleanschoonmaakbedrijf.nl"
  WriteRegStr HKCU "${REGKEY}" "HelpTelephone" "030-2378037"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Verwijderen.exe"'
  WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '"$INSTDIR\Verwijderen.exe" /S'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" 75000
SectionEnd

Section "Snelkoppeling op het bureaublad" SecDesktop
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\icon.ico" 0
SectionEnd

Section "Claude Code installeren (als het nog ontbreekt)" SecClaude
  nsExec::ExecToStack 'cmd /c where claude'
  Pop $0
  Pop $1
  ${If} $0 == 0
    DetailPrint "Claude Code is al geïnstalleerd."
  ${Else}
    DetailPrint "Claude Code installeren…"
    nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://claude.ai/install.ps1 | iex"'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_ICONEXCLAMATION|MB_OK "Claude Code kon niet automatisch worden geïnstalleerd.$\r$\nOpen PowerShell en voer uit:$\r$\nirm https://claude.ai/install.ps1 | iex"
    ${EndIf}
  ${EndIf}
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "De app zelf. Je gegevens blijven bewaard in %APPDATA%\CleanOutreach."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Zet een snelkoppeling met het Clean-logo op je bureaublad."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecClaude} "Installeert Claude Code via het officiële script van claude.ai. Dit gebeurt alleen als Claude Code nog niet op deze pc staat."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM ${EXENAME}'
  Sleep 500
  Delete "$INSTDIR\${EXENAME}"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\LEESMIJ.txt"
  Delete "$INSTDIR\Verwijderen.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\CleanOutreach"
  ; Bewust NIET verwijderd: %APPDATA%\CleanOutreach (je klanten, e-mails en instellingen).
SectionEnd
