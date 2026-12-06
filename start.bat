@echo off
title PC PORT - Mobile Console & PS5/Xbox Controller
cd /d "%~dp0"
echo Starting PC PORT Server...
node server.js --open
echo.
echo Server stopped. Press any key to close...
pause
