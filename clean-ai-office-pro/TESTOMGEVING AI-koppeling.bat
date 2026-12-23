@echo off
title CLEAN BUSINESS PRO - AI-koppeling testomgeving
cd /d "%~dp0backend"
set "PYTHONUTF8=1"
if not exist ".venv-proef\Scripts\python.exe" (
  echo Installeer eerst de testomgeving.
  pause
  exit /b 1
)
echo Koppelt Codex, Claude of Ollama op deze pc aan de TESTOMGEVING.
echo Maak in de testomgeving bij Beheer - AI-koppelingen een koppelcode.
set "CODE="
set /p "CODE=Koppelcode (leeg laten als deze pc al gekoppeld is): "
if not defined CODE goto draaien
.venv-proef\Scripts\python.exe -m cleanbusiness --test pair --server http://127.0.0.1:8100 --code "%CODE%"
if errorlevel 1 (
  pause
  exit /b 1
)
:draaien
echo Laat dit venster open zolang u de AI-koppeling gebruikt.
.venv-proef\Scripts\python.exe -m cleanbusiness --test run
pause
