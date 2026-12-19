@echo off
setlocal

where npm.cmd >nul 2>&1
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\npm.cmd" set "PATH=%ProgramFiles%\nodejs;%PATH%"
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm were not found. Install Node.js 24 and try again.
  pause
  exit /b 1
)

if not exist "%~dp0engine\node_modules\.bin\vite.cmd" (
  echo Dependencies are missing. Installing them now...
  call npm.cmd --prefix "%~dp0engine" ci
  if errorlevel 1 (
    echo Dependency installation failed.
    pause
    exit /b 1
  )
)

echo Starting Fey Warlock. The game will open in your default browser.
echo To stop the game, press Ctrl+C or close this window.
call npm.cmd --prefix "%~dp0engine" run dev -- --open %*
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
