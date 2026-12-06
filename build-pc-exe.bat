@echo off
title Build Standalone PC-PORT-Host.exe
cd /d "%~dp0"
if not exist dist mkdir dist
"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize+ /platform:x64 /out:pc-input-bridge.exe bridge.cs
"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize+ /platform:x64 ^
  /reference:System.Web.Extensions.dll ^
  /resource:public\index.html,index.html ^
  /resource:public\styles.css,styles.css ^
  /resource:public\app.js,app.js ^
  /resource:public\controller.js,controller.js ^
  /resource:public\games.js,games.js ^
  /resource:public\qr.js,qr.js ^
  /resource:public\manifest.json,manifest.json ^
  /resource:public\icon.svg,icon.svg ^
  /resource:lib\Nefarius.ViGEm.Client.dll,Nefarius.ViGEm.Client.dll ^
  /out:dist\PC-PORT-Host.exe pc-host\Program.cs
if %errorlevel%==0 (
  echo SUCCESS: Built dist\PC-PORT-Host.exe
) else (
  echo BUILD FAILED
)
pause
