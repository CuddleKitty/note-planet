@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 便签星球 · 发布到 GitHub

echo ==================================================
echo   把本地代码推送到 GitHub
echo ==================================================
echo.
echo  先在 GitHub 网页新建一个空仓库（不要勾选 README / .gitignore）
echo  地址类似：https://github.com/你的用户名/note-planet.git
echo.

set /p REPO=请粘贴你的仓库地址，然后回车：
if "%REPO%"=="" goto empty

git remote remove origin >nul 2>nul
git remote add origin %REPO%
git branch -M main
echo.
echo 开始推送，若弹出 GitHub 登录窗口，请登录并授权...
echo.
git push -u origin main

echo.
if errorlevel 1 (
  echo 推送失败：请检查仓库地址是否正确、是否已经登录 GitHub。
) else (
  echo 推送成功！以后每次改动，运行本文件即可同步到 GitHub。
)
echo.
pause >nul
exit /b

:empty
echo.
echo 没有输入仓库地址，已取消。
pause >nul
