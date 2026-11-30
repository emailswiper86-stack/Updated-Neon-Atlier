@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=8000"
set "ACTION=add"

if /i "%~1"=="remove" (
  set "ACTION=remove"
  if not "%~2"=="" set "PORT=%~2"
) else if not "%~1"=="" (
  set "PORT=%~1"
)

set "RULE_NAME=Neon Atelier PRO (Local Wi-Fi Port %PORT%)"

:: Check for Administrator privileges; self-elevate via UAC if needed
net session >nul 2>&1
if errorlevel 1 (
  echo Requesting Administrator permission to update Windows Defender Firewall...
  set "NA_SELF=%~f0"
  set "NA_ARGS=%*"
  powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "if ([string]::IsNullOrWhiteSpace($env:NA_ARGS)) { Start-Process -FilePath $env:NA_SELF -Verb RunAs } else { Start-Process -FilePath $env:NA_SELF -ArgumentList $env:NA_ARGS -Verb RunAs }"
  if errorlevel 1 (
    echo.
    echo [INFO] Elevation was canceled. No firewall changes were made.
    pause
    exit /b 1
  )
  exit /b 0
)

netsh advfirewall firewall delete rule name="%RULE_NAME%" >nul 2>&1

if /i "%ACTION%"=="remove" (
  echo.
  echo Removed Windows Firewall rule: "%RULE_NAME%"
  echo.
  pause
  exit /b 0
)

:: Allow inbound TCP on the specified port strictly for Private Wi-Fi/LAN networks
netsh advfirewall firewall add rule name="%RULE_NAME%" dir=in action=allow protocol=TCP localport=%PORT% profile=private >nul
if errorlevel 1 (
  echo.
  echo [ERROR] Failed to add Windows Firewall rule for port %PORT%.
  echo.
  pause
  exit /b 1
)

echo.
echo [OK] Added Windows Firewall rule:
echo      "%RULE_NAME%"
echo      Scope: Inbound TCP port %PORT%, Private networks only ^(not Public^).
echo.
echo You can now open the Phone ^(Wi-Fi^) URL shown by start-local.bat on your phone.
echo To remove this rule later, run: setup-firewall.bat remove
echo.
pause
endlocal
exit /b 0
