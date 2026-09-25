@echo off
setlocal EnableExtensions
set "PROJECT_DIR=%~dp0."
set "ENGINE="

if defined GODOT_EXE if exist "%GODOT_EXE%" set "ENGINE=%GODOT_EXE%"
if not defined ENGINE if exist "%~dp0..\..\..\GoDot-Engine\Godot_v4.7.2-stable_win64.exe" set "ENGINE=%~dp0..\..\..\GoDot-Engine\Godot_v4.7.2-stable_win64.exe"
if not defined ENGINE for /f "delims=" %%G in ('where godot 2^>nul') do if not defined ENGINE set "ENGINE=%%G"

if not defined ENGINE (
    echo Godot 4 executable not found.
    echo Set GODOT_EXE to your Godot executable or add godot to PATH.
    exit /b 2
)

if not exist "%PROJECT_DIR%\Saved" mkdir "%PROJECT_DIR%\Saved"
set "LOG_FILE=%PROJECT_DIR%\Saved\autotest.log"

"%ENGINE%" --headless --path "%PROJECT_DIR%" --script res://tests/autotest.gd > "%LOG_FILE%" 2>&1
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo AUTOTEST FAILED. Full log: "%LOG_FILE%"
    type "%LOG_FILE%"
    exit /b %EXIT_CODE%
)

findstr /c:"AUTOTEST PASS" "%LOG_FILE%" >nul
if errorlevel 1 (
    echo AUTOTEST FAILED: pass marker was not found. Full log: "%LOG_FILE%"
    type "%LOG_FILE%"
    exit /b 1
)

for /f "delims=" %%A in ('findstr /c:"AUTOTEST PASS" "%LOG_FILE%"') do echo %%A
exit /b 0
