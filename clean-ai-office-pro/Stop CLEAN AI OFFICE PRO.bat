@echo off
title CLEAN AI OFFICE PRO stoppen
powershell -NoProfile -ExecutionPolicy Bypass -Command "& '%~dp0scripts\stoppen.ps1' 3000,8000"
echo CLEAN AI OFFICE PRO is gestopt.
timeout /t 3 >nul
