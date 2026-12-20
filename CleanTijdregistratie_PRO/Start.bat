@echo off
rem CLEAN TIJDREGISTRATIE PRO starten op poort 8120
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo Nog niet geinstalleerd. Voer eerst Installeren.bat uit.
  pause
  exit /b 1
)
start "" http://localhost:8120
title CLEAN TIJDREGISTRATIE PRO (dit venster open laten)
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8120 --proxy-headers
pause
