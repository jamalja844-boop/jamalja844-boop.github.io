@echo off
rem Clean AI Sales Agent - Starten
title Clean AI Sales Agent - Starten
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\clean.ps1" -Actie starten
