@echo off
rem Clean AI Sales Agent - Installeren
title Clean AI Sales Agent - Installeren
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\clean.ps1" -Actie installeren
