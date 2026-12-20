@echo off
title CLEAN AI OFFICE PRO stoppen
taskkill /fi "WINDOWTITLE eq CleanOffice-backend*" /t /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq CleanOffice-frontend*" /t /f >nul 2>&1
echo CLEAN AI OFFICE PRO is gestopt.
timeout /t 3 >nul
