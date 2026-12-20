@echo off
rem @@NAME@@ stoppen (alleen het proces dat op poort @@PORT@@ luistert)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":@@PORT@@ " ^| findstr LISTENING') do taskkill /PID %%p /F
