@echo off
cd /d "%~dp0"
echo Installing AgentGuard dependencies and verifying local Qwen model.
call npm.cmd ci --ignore-scripts --no-fund
if errorlevel 1 goto failed
call npm.cmd run setup
if errorlevel 1 goto failed
echo Setup complete. Run Start AgentGuard.cmd.
pause
exit /b 0
:failed
echo Could not complete setup. Check Node.js 24 and network access.
pause
exit /b 1
