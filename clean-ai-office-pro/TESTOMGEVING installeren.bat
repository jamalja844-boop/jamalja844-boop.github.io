@echo off
title CLEAN BUSINESS PRO - testomgeving installeren
cd /d "%~dp0"
call scripts\proef-omgeving.bat
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\proef-installeren.ps1"
