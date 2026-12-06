@echo off
echo Adding Windows Firewall rule for PC PORT (TCP Port 3000)...
netsh advfirewall firewall delete rule name="PC PORT Mobile Console" >nul 2>&1
netsh advfirewall firewall add rule name="PC PORT Mobile Console" dir=in action=allow protocol=TCP localport=3000 profile=any
if %errorlevel%==0 (
    echo SUCCESS: Port 3000 is now open for your phone on Wi-Fi!
) else (
    echo FAILED: Please right-click allow-firewall.bat and choose "Run as administrator".
)
pause
