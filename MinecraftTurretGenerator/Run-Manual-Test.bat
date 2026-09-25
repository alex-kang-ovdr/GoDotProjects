@echo off
setlocal EnableExtensions
set "PROJECT_DIR=%~dp0."

echo ================================================================
echo Minecraft Style Turret Generator - Manual Test
echo ================================================================
echo.
type "%PROJECT_DIR%docs\MANUAL_TEST.md"
echo.
pause
call "%PROJECT_DIR%Run-Game.bat"
exit /b %ERRORLEVEL%
