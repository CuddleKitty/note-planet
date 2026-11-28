@echo off
cd /d "%~dp0"
title Note Planet - Enable autostart

del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Note Planet.vbs" >nul 2>nul

copy /y "start-server-silent.vbs" "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Note Planet Server.vbs" >nul
if errorlevel 1 (
  echo Failed to enable autostart for the local server.
) else (
  echo Local server autostart enabled.
)

echo.
echo IMPORTANT: also open the Oray (PeanutHull) client settings
echo and enable "Start with Windows" there.
echo.
echo The site works only while this computer is on.
pause