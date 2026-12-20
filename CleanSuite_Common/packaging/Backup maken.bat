@echo off
rem Handmatige back-up van @@NAME@@ (database + bestanden) in backend\data\backups
cd /d "%~dp0backend"
".venv\Scripts\python.exe" -m app.manage backup
pause
