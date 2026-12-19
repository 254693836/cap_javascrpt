@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 LTS or later first. & pause & exit /b 1)
call npm ci
if errorlevel 1 goto fail
call npm run build:ui
if errorlevel 1 goto fail
if not exist db.sqlite (
  call npm run init-db
  if errorlevel 1 goto fail
)
echo Setup completed. Run start.cmd.
pause
exit /b 0
:fail
echo Setup failed. See the error above.
pause
exit /b 1
