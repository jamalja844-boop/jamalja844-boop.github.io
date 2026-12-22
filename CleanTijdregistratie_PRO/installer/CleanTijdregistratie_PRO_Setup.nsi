; CleanTijdregistratie_PRO_Setup.exe - installatieprogramma voor Windows 10/11
; Bouwen: makensis /DVERSION=1.0.0 /DSRC=<map met programmabestanden incl. backend\web> /DOUTFILE=<pad> CleanTijdregistratie_PRO_Setup.nsi
; - Installeert per gebruiker (geen beheerdersrechten) in %LOCALAPPDATA%\Programs\CleanTijdregistratie_PRO.
; - backend\.env en backend\data (database-instellingen, documenten, back-ups) worden nooit overschreven of verwijderd.
; - Python en PostgreSQL worden alleen na uw bevestiging (gratis, via winget) geinstalleerd.
Unicode true
!include "MUI2.nsh"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRC
  !define SRC "..\build\app"
!endif
!ifndef OUTFILE
  !define OUTFILE "CleanTijdregistratie_PRO_Setup.exe"
!endif
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\CleanTijdregistratie_PRO"

Name "CLEAN TIJDREGISTRATIE PRO"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\CleanTijdregistratie_PRO"
InstallDirRegKey HKCU "Software\CleanTijdregistratie_PRO" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Clean Schoonmaakbedrijf B.V. - 030-2378037"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "CLEAN TIJDREGISTRATIE PRO"
VIAddVersionKey "CompanyName" "Clean Schoonmaakbedrijf B.V."
VIAddVersionKey "FileDescription" "CLEAN TIJDREGISTRATIE PRO installatie"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Clean Schoonmaakbedrijf B.V."
!define MUI_ICON "app.ico"
!define MUI_UNICON "app.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "CLEAN TIJDREGISTRATIE PRO installeren"
!define MUI_WELCOMEPAGE_TEXT "Dit installeert CLEAN TIJDREGISTRATIE PRO van Clean Schoonmaakbedrijf B.V. als zelfstandige applicatie met een eigen database (poort 8120).$\r$\n$\r$\nNa het kopieren opent een venster dat Python en PostgreSQL controleert (en alleen met uw toestemming gratis installeert), de database aanmaakt en de eerste eigenaar instelt.$\r$\n$\r$\nBestaande instellingen en gegevens blijven behouden."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "De bestanden zijn geinstalleerd. Volg de stappen in het installatievenster (database en Python-pakketten).$\r$\n$\r$\nDaarna start u het programma via het bureaublad: 'CLEAN TIJDREGISTRATIE PRO'."
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Dutch"

Section "Programma"
  SetOutPath "$INSTDIR"
  File /r /x ".venv" /x "node_modules" /x "data" /x ".env" /x "__pycache__" "${SRC}\*.*"
  File "app.ico"
  WriteRegStr HKCU "Software\CleanTijdregistratie_PRO" "InstallDir" "$INSTDIR"
  CreateShortCut "$DESKTOP\CLEAN TIJDREGISTRATIE PRO.lnk" "$INSTDIR\Start.bat" "" "$INSTDIR\app.ico"
  CreateDirectory "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO"
  CreateShortCut "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO\CLEAN TIJDREGISTRATIE PRO starten.lnk" "$INSTDIR\Start.bat" "" "$INSTDIR\app.ico"
  CreateShortCut "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO\CLEAN TIJDREGISTRATIE PRO stoppen.lnk" "$INSTDIR\Stop.bat"
  CreateShortCut "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO\Back-up maken.lnk" "$INSTDIR\Backup maken.bat"
  CreateShortCut "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO\Installatie bijwerken.lnk" "$INSTDIR\Installeren.bat"
  CreateShortCut "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO\Handleiding.lnk" "$INSTDIR\docs\HANDLEIDING.md"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${REG}" "DisplayName" "CLEAN TIJDREGISTRATIE PRO"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "Publisher" "Clean Schoonmaakbedrijf B.V."
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  IfSilent +2
  Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\scripts\installeren.ps1"'
SectionEnd

Section "Uninstall"
  ; programmabestanden weg; backend\.env en backend\data (gegevens, back-ups) en de database blijven bewaard
  Delete "$DESKTOP\CLEAN TIJDREGISTRATIE PRO.lnk"
  RMDir /r "$SMPROGRAMS\CLEAN TIJDREGISTRATIE PRO"
  RMDir /r "$INSTDIR\backend\app"
  RMDir /r "$INSTDIR\backend\web"
  RMDir /r "$INSTDIR\backend\.venv"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\database"
  RMDir /r "$INSTDIR\mobile"
  Delete "$INSTDIR\*.bat"
  Delete "$INSTDIR\*.md"
  Delete "$INSTDIR\app.ico"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${REG}"
  DeleteRegKey HKCU "Software\CleanTijdregistratie_PRO"
  MessageBox MB_ICONINFORMATION "CLEAN TIJDREGISTRATIE PRO is verwijderd. Uw database en de map $INSTDIR\backend\data (documenten, back-ups) en backend\.env zijn bewaard."
SectionEnd
