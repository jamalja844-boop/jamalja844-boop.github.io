@echo off
rem CLEAN TIJDREGISTRATIE PRO stoppen (alleen het proces dat op poort 8120 luistert)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8120 " ^| findstr LISTENING') do taskkill /PID %%p /F
