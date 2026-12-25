@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command "& '%~dp0scripts\stoppen.ps1' 3100,8100"
echo De testomgeving is gestopt.
timeout /t 3 >nul
