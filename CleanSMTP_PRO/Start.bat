@echo off
rem CLEAN SMTP PRO starten op poort 8110
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo Nog niet geinstalleerd. Voer eerst Installeren.bat uit.
  pause
  exit /b 1
)
start "" http://localhost:8110
title CLEAN SMTP PRO (dit venster open laten)
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8110 --proxy-headers
pause
