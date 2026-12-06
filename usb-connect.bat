@echo off
title PC PORT - USB Cable Connection (ADB Reverse)
cd /d "%~dp0"
echo Checking for Android ADB over USB...
set "ADB_BIN="
where adb >nul 2>&1 && set "ADB_BIN=adb"
if "%ADB_BIN%"=="" if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB_BIN=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"

if "%ADB_BIN%"=="" (
    echo ADB not found on this PC.
    echo.
    echo Easy USB Method ^(No ADB needed^):
    echo   1. Plug your phone into PC with a USB cable.
    echo   2. On your phone: Settings -^> Hotspot ^& Tethering -^> Turn ON "USB Tethering".
    echo   3. Open the USB URL shown in PC Host Dashboard on your phone browser!
    pause
    exit /b 0
)

"%ADB_BIN%" devices
"%ADB_BIN%" reverse tcp:3000 tcp:3000
if %errorlevel%==0 (
    echo.
    echo SUCCESS: USB tunnel active!
    echo On your phone browser, open: http://localhost:3000
) else (
    echo.
    echo Make sure USB Debugging is enabled on your Android phone, or use USB Tethering instead.
)
pause
