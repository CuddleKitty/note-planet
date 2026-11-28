@echo off
cd /d "%~dp0"

if not exist "data\db.json" (
  echo No data file yet. Start the site first.
  pause
  exit /b
)

if not exist "backups" mkdir "backups"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$stamp=Get-Date -Format 'yyyyMMdd-HHmm'; Copy-Item 'data\db.json' ('backups\db-'+$stamp+'.json') -Force; Get-ChildItem 'backups\db-*.json' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force; Write-Host ('Backup saved: backups\db-'+$stamp+'.json')"

echo.
echo Backups are kept for 30 days.
pause