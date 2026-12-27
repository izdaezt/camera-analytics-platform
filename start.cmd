@echo off
rem Nhap dup de chay app. Sau khi sua ma thi chay: scripts\local.ps1 start (build lai).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\local.ps1" start -SkipBuild
if errorlevel 1 (pause & exit /b 1)
start http://localhost:3100
timeout /t 5
