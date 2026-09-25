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

echo Starting Minecraft Style Turret Generator...
"%ENGINE%" --path "%PROJECT_DIR%" %*
exit /b %ERRORLEVEL%
