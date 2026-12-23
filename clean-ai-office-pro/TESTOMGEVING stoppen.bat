@echo off
taskkill /fi "WINDOWTITLE eq CleanProef-backend*" /t /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq CleanProef-frontend*" /t /f >nul 2>&1
echo De testomgeving is gestopt.
timeout /t 3 >nul
