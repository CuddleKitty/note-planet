@echo off
cd /d "%~dp0"
if not exist "data\db.json" exit /b
if not exist "backups" mkdir "backups"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$stamp=Get-Date -Format 'yyyyMMdd-HHmm'; Copy-Item 'data\db.json' ('backups\db-'+$stamp+'.json') -Force; Get-ChildItem 'backups\db-*.json' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force"