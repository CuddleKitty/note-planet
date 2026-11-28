@echo off
cd /d "%~dp0"
title Note Planet - Publish to GitHub

set "REPO=%~1"

echo ==================================================
echo   Publish this project to GitHub
echo ==================================================
echo.
echo  1) Create an EMPTY repository on GitHub first.
echo     Do not add README / .gitignore / license.
echo  2) Repository URL looks like:
echo     https://github.com/YOUR_NAME/note-planet.git
echo.

if not "%REPO%"=="" goto haveRepo
set /p REPO=Repository URL: 
if "%REPO%"=="" goto empty

:haveRepo
git remote remove origin >nul 2>nul
git remote add origin "%REPO%"
git branch -M main
echo.
echo Pushing... If a GitHub login window appears, sign in.
echo.
git push -u origin main

echo.
if errorlevel 1 (
  echo Push failed. Check the repository URL and your GitHub login.
) else (
  echo Done. Run this file again after future updates.
)
echo.
pause
exit /b

:empty
echo.
echo Cancelled: no repository URL entered.
pause