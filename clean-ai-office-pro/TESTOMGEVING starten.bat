@echo off
title CLEAN BUSINESS PRO - testomgeving
cd /d "%~dp0"
call scripts\proef-omgeving.bat
if not exist "backend\.venv-proef\Scripts\python.exe" goto nietklaar
if not exist "frontend\.next-proef\BUILD_ID" goto nietklaar

echo De testomgeving wordt gestart...
start "CleanProef-backend" /min cmd /c "cd backend && .venv-proef\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8100 >> proefdata\backend.log 2>&1"
start "CleanProef-frontend" /min cmd /c "cd frontend && node node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3100 >> ..\backend\proefdata\frontend.log 2>&1"

set /a n=0
:wacht
timeout /t 2 /nobreak >nul
set /a n+=1
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3100/api/health -TimeoutSec 2) | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 goto klaar
if %n% lss 45 goto wacht
echo Starten is niet gelukt. Bekijk backend\proefdata\backend.log en frontend.log.
pause
exit /b 1

:klaar
rem Eigen programmavenster via Microsoft Edge; anders de standaardbrowser
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (start "" "%EDGE%" --app=http://localhost:3100/commandocentrum) else (start "" http://localhost:3100/commandocentrum)
echo.
echo De testomgeving draait op http://localhost:3100
if exist "backend\proefdata\EERSTE_WACHTWOORD.txt" type "backend\proefdata\EERSTE_WACHTWOORD.txt"
echo.
echo Stoppen: "TESTOMGEVING stoppen.bat"
pause
exit /b 0

:nietklaar
echo De testomgeving is nog niet geinstalleerd. Dubbelklik eerst op "TESTOMGEVING installeren.bat".
pause
exit /b 1
