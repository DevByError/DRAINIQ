@echo off
rem DRAINIQ - start the backend and the dashboard on this laptop, then open the browser.
cd /d "%~dp0"
start "DRAINIQ backend" cmd /k "cd /d %~dp0backend && python -m uvicorn app.main:app --port 8000"
if not exist "%~dp0frontend\node_modules" (cd /d "%~dp0frontend" && call npm install)
start "DRAINIQ dashboard" cmd /k "cd /d %~dp0frontend && npm run dev"
echo Waiting for the dashboard to start...
timeout /t 12 /nobreak >nul
start "" http://localhost:3000
