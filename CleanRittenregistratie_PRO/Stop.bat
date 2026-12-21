@echo off
rem CLEAN RITTENREGISTRATIE PRO stoppen (alleen het proces dat op poort 8130 luistert)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8130 " ^| findstr LISTENING') do taskkill /PID %%p /F
