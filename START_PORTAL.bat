@echo off
title J and D Institute of Nursing - Employee Leave Portal
color 0A
echo =======================================================================
echo   J AND D INSTITUTE OF NURSING - EMPLOYEE LEAVE PORTAL
echo =======================================================================
echo.
cd /d %~dp0

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed!
    echo Please install Node.js from https://nodejs.org
    echo Opening static index.html fallback...
    start public\index.html
    pause
    exit /b
)

if not exist node_modules (
    echo Installing dependencies (first-time setup)...
    call npm install
)

echo Starting portal server on http://localhost:5000...
start http://localhost:5000
npm start
pause
