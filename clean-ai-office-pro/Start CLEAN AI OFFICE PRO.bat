@echo off
title CLEAN AI OFFICE PRO
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" (
  echo Het programma is nog niet geinstalleerd. Dubbelklik eerst op Installeren.bat.
  pause
  exit /b 1
)
rem PostgreSQL-hulpprogramma's (pg_dump voor back-ups) toevoegen aan PATH
for /d %%D in ("C:\Program Files\PostgreSQL\*") do if exist "%%D\bin\pg_dump.exe" set "PATH=%%D\bin;%PATH%"

echo CLEAN AI OFFICE PRO wordt gestart...
start "CleanOffice-backend" /min cmd /c "cd /d "%~dp0backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 >> data\backend.log 2>&1"
start "CleanOffice-frontend" /min cmd /c "cd /d "%~dp0frontend" && npm run start -- -H 127.0.0.1 >> ..\backend\data\frontend.log 2>&1"

rem Wachten tot de backend reageert (maximaal 90 seconden)
set /a n=0
:wacht
timeout /t 2 /nobreak >nul
set /a n+=1
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3000/api/health -TimeoutSec 2) | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 if %n% lss 45 goto wacht

rem Eigen programmavenster via Microsoft Edge; anders de standaardbrowser
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (start "" "%EDGE%" --app=http://localhost:3000) else (start "" http://localhost:3000)
echo.
echo Het programma draait. Sluit dit venster NIET als u ermee werkt;
echo gebruik "Stop CLEAN AI OFFICE PRO.bat" om te stoppen.
echo Logbestanden: backend\data\backend.log en backend\data\frontend.log
pause
