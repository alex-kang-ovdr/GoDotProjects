@echo off
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (python -u serve.py) else (py -3 -u serve.py)
pause
