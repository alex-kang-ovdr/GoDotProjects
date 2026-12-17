@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_BIN=%PLAYHUB_NODE24%"
if not defined NODE_BIN set "NODE_BIN=%~dp0artifacts\local-runtime\node24\node.exe"
if not exist "%NODE_BIN%" set "NODE_BIN=node"
set "MODE=--detach"
if /i "%~1"=="--attached" set "MODE="
"%NODE_BIN%" tools\devops\launchpad\launchpad\single-instance.mjs --port 18490 --health /api/health --name PlayHubWorkbench --cwd . %MODE% -- node tools\devops\launchpad\launchpad\server.mjs --port 18490 --no-browser
exit /b %errorlevel%
