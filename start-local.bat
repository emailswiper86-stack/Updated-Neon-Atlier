@echo off
setlocal EnableExtensions
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=8000"
set "APP_URL=http://localhost:%PORT%"
set "HEALTH_URL=http://127.0.0.1:%PORT%/api/health"

if not exist "local_server.py" (
  echo.
  echo [ERROR] Server script not found ^(local_server.py is missing^).
  echo Please re-extract the complete Neon Atelier PRO archive and try again.
  echo.
  pause
  exit /b 1
)

if not exist "prebuilt\index.html" if not exist "dist\index.html" if not exist "src\main.tsx" (
  echo.
  echo [ERROR] Application files are missing ^(neither prebuilt\index.html nor src\main.tsx found^).
  echo Please re-extract the complete Neon Atelier PRO archive and try again.
  echo.
  pause
  exit /b 1
)

:: 1. Check whether Neon Atelier PRO is already running or port is occupied
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$port = [int]'%PORT%'; $url = '%HEALTH_URL%'; " ^
  "try { " ^
  "  $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2; " ^
  "  if ($r.StatusCode -eq 200 -and $r.Content -match 'Neon Atelier PRO') { exit 0 } " ^
  "  exit 2 " ^
  "} catch { " ^
  "  $c = New-Object System.Net.Sockets.TcpClient; " ^
  "  try { " ^
  "    $ar = $c.BeginConnect('127.0.0.1', $port, $null, $null); " ^
  "    if ($ar.AsyncWaitHandle.WaitOne(500, $false) -and $c.Connected) { $c.Close(); exit 2 } " ^
  "  } catch {} " ^
  "  try { $c.Close() } catch {} " ^
  "  exit 1 " ^
  "}"
set "PORT_STATE=%errorlevel%"

if "%PORT_STATE%"=="0" (
  echo.
  echo [Neon Atelier PRO] Server is already running on port %PORT%.
  echo Opening %APP_URL% in your browser...
  start "" "%APP_URL%"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

if "%PORT_STATE%"=="2" (
  echo.
  echo [ERROR] Port %PORT% is already occupied by another application.
  echo.
  echo To resolve this:
  echo   1. Close the other program using port %PORT%, OR
  echo   2. Launch with a custom port, e.g.:
  echo      cmd /c "set PORT=8080 && start-local.bat"
  echo.
  pause
  exit /b 1
)

:: 2. Locate an existing Python 3.8+ runtime or bootstrap portable Python
set "PY_EXE="
set "PY_ARGS="

if exist "runtime\python\python.exe" (
  "runtime\python\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
  if not errorlevel 1 (
    set "PY_EXE=%~dp0runtime\python\python.exe"
    goto :run_server
  )
)

where py >nul 2>&1
if not errorlevel 1 (
  py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
  if not errorlevel 1 (
    set "PY_EXE=py"
    set "PY_ARGS=-3"
    goto :run_server
  )
)

where python >nul 2>&1
if not errorlevel 1 (
  python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
  if not errorlevel 1 (
    set "PY_EXE=python"
    goto :run_server
  )
)

:: 3. Automatic one-time portable Python download (no installer or admin rights)
echo.
echo Python 3 was not found on this PC.
echo Downloading a self-contained portable Python runtime into .\runtime\python ...
echo ^(One-time setup, ~11 MB, no system installation or Node.js required^)
echo.

set "EMBED_URL=https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip"
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" (
  if not defined PROCESSOR_ARCHITEW6432 (
    set "EMBED_URL=https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-win32.zip"
  )
)

if not exist "runtime" mkdir "runtime"
if exist "runtime\python" rmdir /s /q "runtime\python"
mkdir "runtime\python"

set "NA_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; " ^
  "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; " ^
  "$rt = Join-Path $env:NA_DIR 'runtime'; " ^
  "$zip = Join-Path $rt 'python-embed.zip'; " ^
  "$dest = Join-Path $rt 'python'; " ^
  "Invoke-WebRequest -Uri '%EMBED_URL%' -OutFile $zip -UseBasicParsing; " ^
  "Expand-Archive -Path $zip -DestinationPath $dest -Force; " ^
  "Remove-Item $zip -Force"

if errorlevel 1 (
  echo.
  echo [ERROR] Could not download portable Python automatically.
  echo Please check your internet connection and retry, or install Python 3 from:
  echo   https://www.python.org/downloads/windows/
  echo.
  pause
  exit /b 1
)

if not exist "runtime\python\python.exe" (
  echo.
  echo [ERROR] Portable Python extraction did not produce runtime\python\python.exe.
  echo.
  pause
  exit /b 1
)

"runtime\python\python.exe" -c "import http.server, json, socket" >nul 2>&1
if errorlevel 1 (
  echo.
  echo [ERROR] Downloaded portable Python failed self-check.
  echo.
  pause
  exit /b 1
)

set "PY_EXE=%~dp0runtime\python\python.exe"

:run_server
echo.
echo Starting Neon Atelier PRO on port %PORT%...
"%PY_EXE%" %PY_ARGS% -u "%~dp0local_server.py" --port %PORT%
set "SERVER_EXIT=%errorlevel%"

if not "%SERVER_EXIT%"=="0" (
  echo.
  echo [ERROR] Neon Atelier PRO stopped unexpectedly ^(exit code %SERVER_EXIT%^).
  echo.
  pause
  exit /b %SERVER_EXIT%
)

endlocal
exit /b 0