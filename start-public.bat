@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 便签星球 · 临时公网分享

echo.
echo  ==================================================
echo    便签星球 · 启动服务并创建临时公网地址
echo  ==================================================
echo.

echo  [1/2] 启动本地服务（端口 3000）...
start "便签星球服务" /min cmd /c "node server.js"
timeout /t 3 /nobreak >nul

echo  [2/2] 正在创建临时公网隧道，请稍候...
echo.
echo  下面出现的 https://xxxx.trycloudflare.com 就是公网地址。
echo  把这个地址发给朋友即可；把其中域名替换进你的便签墙链接。
echo  例如：https://xxxx.trycloudflare.com/s/你的空间ID?share=邀请码
echo.
echo  关闭这个窗口或按 Ctrl+C 后，公网地址就会失效。
echo  --------------------------------------------------
echo.

tools\cloudflared.exe tunnel --url http://127.0.0.1:3000 --no-autoupdate

echo.
echo  公网隧道已关闭。按任意键退出。
pause >nul
