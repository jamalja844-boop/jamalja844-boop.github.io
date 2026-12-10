@echo off
rem Clean AI Sales Agent - Bijwerken
title Clean AI Sales Agent - Bijwerken
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\clean.ps1" -Actie bijwerken
