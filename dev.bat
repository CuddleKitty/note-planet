@echo off
cd /d "%~dp0"
title Note Planet - Local Dev Preview

set PORT=3001
set DATA_DIR=%~dp0data-dev

echo ==================================================
echo   Note Planet - Development preview
echo   Port: 3001    Data folder: data-dev
echo.
echo   Edit files in public/: refresh the browser.
echo   server.js restarts automatically.
echo   Local:  http://localhost:3001
echo   Phone:  http://YOUR_PC_IP:3001 (same WiFi)
echo ==================================================
echo.

node --watch server.js

echo.
echo Dev server stopped. Press any key to exit.
pause >nul