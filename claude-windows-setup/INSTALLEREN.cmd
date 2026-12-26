@echo off
setlocal
title Claude Code: connectors en Skills
if not exist "%~dp0installeren.ps1" (
  echo Pak eerst het ZIP-bestand volledig uit en start INSTALLEREN.cmd opnieuw.
  pause
  exit /b 1
)
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0installeren.ps1" %*
set "RESULTAAT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULTAAT%
