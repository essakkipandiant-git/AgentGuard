@echo off
cd /d "%~dp0"
echo AgentGuard - open http://127.0.0.1:4781 in your browser
echo Keep this window open. Press Ctrl+C to stop.
node server.mjs
pause
