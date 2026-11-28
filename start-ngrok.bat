@echo off
cd /d "%~dp0"
title Note Planet - Public (ngrok)

if not exist "ngrok-domain.txt" goto noDomain
set /p DOMAIN=<ngrok-domain.txt
if "%DOMAIN%"=="" goto noDomain

if exist "data\db.json" (
  if not exist "backups" mkdir "backups"
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$stamp=Get-Date -Format 'yyyyMMdd-HHmm'; Copy-Item 'data\db.json' ('backups\db-'+$stamp+'.json') -Force; Get-ChildItem 'backups\db-*.json' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force" >nul 2>nul
)

echo Starting local server on port 3000...
start "Note Planet Server" /min cmd /c "node server.js"
timeout /t 3 /nobreak >nul

echo.
echo ==================================================
echo   Public address:  https://%DOMAIN%
echo ==================================================
echo.
echo Keep this window open while friends are using the site.
echo Press Ctrl+C to stop the public address.
echo.

tools\ngrok.exe http 3000 --domain=%DOMAIN%

echo.
echo Tunnel stopped. Press any key to exit.
pause
exit /b

:noDomain
echo.
echo ngrok-domain.txt is missing or empty.
echo Please run setup-ngrok.bat first.
pause