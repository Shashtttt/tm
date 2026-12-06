@echo off
title PC PORT - Enable Real Xbox 360 Virtual Controller (ViGEmBus)
cd /d "%~dp0"
echo Downloading Nefarius.ViGEm.Client.dll for your installed ViGEmBus driver...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$pkg = Join-Path $env:TEMP 'vigemclient.zip';" ^
  "$extract = Join-Path $env:TEMP 'vigemclient_ext';" ^
  "Invoke-WebRequest -Uri 'https://www.nuget.org/api/v2/package/Nefarius.ViGEm.Client' -OutFile $pkg -UseBasicParsing;" ^
  "if (Test-Path $extract) { Remove-Item $extract -Recurse -Force };" ^
  "Expand-Archive -Path $pkg -DestinationPath $extract -Force;" ^
  "$dll = Get-ChildItem -Path (Join-Path $extract 'lib') -Filter 'Nefarius.ViGEm.Client.dll' -Recurse | Where-Object { $_.FullName -match 'net4' -or $_.FullName -match 'netstandard2\.0' } | Select-Object -First 1;" ^
  "if (-not $dll) { throw 'Could not find compatible Nefarius.ViGEm.Client.dll inside NuGet package.' };" ^
  "New-Item -ItemType Directory -Path 'lib' -Force | Out-Null;" ^
  "Copy-Item $dll.FullName -Destination 'lib\Nefarius.ViGEm.Client.dll' -Force;" ^
  "Write-Host 'SUCCESS: Installed' $dll.FullName '-> lib\Nefarius.ViGEm.Client.dll'"

if %errorlevel%==0 (
    echo.
    echo DONE! Restart start.bat and games will now detect a REAL Xbox 360 Controller!
) else (
    echo.
    echo FAILED: Check internet connection or run as Administrator.
)
pause
