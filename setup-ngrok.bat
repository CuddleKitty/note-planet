@echo off
cd /d "%~dp0"
title Note Planet - ngrok setup

echo ==================================================
echo   Note Planet - ngrok setup
echo ==================================================
echo.
echo  1) Sign up / log in at: https://dashboard.ngrok.com
echo  2) Copy "Your Authtoken" from the dashboard.
echo  3) Create a free static domain under "Domains",
echo     for example: your-name.ngrok-free.app
echo.

set /p TOKEN=ngrok Authtoken: 
if "%TOKEN%"=="" goto empty

tools\ngrok.exe config add-authtoken %TOKEN%
echo.
echo Authtoken saved.
echo.

set /p DOMAIN=Your static domain (e.g. xxx.ngrok-free.app): 
if "%DOMAIN%"=="" goto noDomain
>ngrok-domain.txt echo %DOMAIN%
echo.
echo Domain saved to ngrok-domain.txt
echo.
echo Next: double-click start-ngrok.bat
echo (or enable-autostart.bat to start it on login)
pause
exit /b

:empty
echo.
echo No authtoken entered. Cancelled.
pause
exit /b

:noDomain
echo.
echo No domain entered. You can edit ngrok-domain.txt later.
pause