@echo off
cd /d "%~dp0"
title Note Planet - Temporary Public Share

echo.
echo  ==================================================
echo    Note Planet - Start server and public tunnel
echo  ==================================================
echo.

echo  [1/2] Starting local server on port 3000...
start "Note Planet Server" /min cmd /c "node server.js"
timeout /t 3 /nobreak >nul

echo  [2/2] Creating a temporary public tunnel...
echo.
echo  Copy the https://xxxx.trycloudflare.com address below.
echo  Example: https://xxxx.trycloudflare.com/s/YOUR_ID?share=TOKEN
echo.
echo  Closing this window stops the public address.
echo  --------------------------------------------------
echo.

tools\cloudflared.exe tunnel --url http://127.0.0.1:3000 --no-autoupdate

echo.
echo  Tunnel closed. Press any key to exit.
pause >nul