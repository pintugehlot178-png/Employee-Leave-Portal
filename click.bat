@echo off
cd /d %~dp0
where node >nul 2>nul
if %errorlevel% equ 0 (
    call START_PORTAL.bat
) else (
    echo Launching Portal in default browser...
    start public\index.html
)
