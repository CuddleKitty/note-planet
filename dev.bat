@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 便签星球 · 本地开发预览

set PORT=3001
set DATA_DIR=%~dp0data-dev

echo ==================================================
echo   便签星球 开发预览
echo   端口：3001    数据目录：data-dev（和正式数据分开）
echo.
echo   改 public 里的前端文件：刷新浏览器即可看到
echo   改 server.js：会自动重启
echo   本机访问：http://localhost:3001
echo   手机同 WiFi 访问：http://你的电脑IP:3001
echo ==================================================
echo.

node --watch server.js

echo.
echo 开发预览已停止。按任意键关闭。
pause >nul
