@echo off
rem Maakt direct een back-up (dezelfde functie als de nachtelijke back-up om 02:15).
cd /d "%~dp0..\backend"
for /d %%D in ("C:\Program Files\PostgreSQL\*") do if exist "%%D\bin\pg_dump.exe" set "PATH=%%D\bin;%PATH%"
.venv\Scripts\python.exe -c "from app.db import SessionLocal; from app.services.it import backup; db=SessionLocal(); b=backup(db); print(b.status, b.path, b.message)"
pause
