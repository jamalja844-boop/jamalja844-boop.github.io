@echo off
rem CLEAN RITTENREGISTRATIE PRO starten op poort 8130
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo Nog niet geinstalleerd. Voer eerst Installeren.bat uit.
  pause
  exit /b 1
)
rem Eigen programmavenster via Microsoft Edge; anders de standaardbrowser
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (start "" "%EDGE%" --app=http://localhost:8130) else (start "" http://localhost:8130)
title CLEAN RITTENREGISTRATIE PRO (dit venster open laten)
echo Serveradres voor de telefoon-app (telefoon op hetzelfde wifi-netwerk):
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\serveradres.ps1" -Port 8130
echo.
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8130 --proxy-headers
pause
