@echo off
rem CLEAN SMTP PRO stoppen (alleen het proces dat op poort 8110 luistert)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8110 " ^| findstr LISTENING') do taskkill /PID %%p /F
