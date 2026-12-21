@echo off
title MuseDix Build EXE
cd /d "%~dp0"
echo ============================================
echo   MuseDix EXE Builder
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found.
  echo Please install Node.js LTS from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm not found. Please reinstall Node.js LTS from https://nodejs.org
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set VER=%%v
echo Building MuseDix v%VER% ...
echo.
echo   [1] Portable EXE  - one file, no install, double-click to run
echo   [2] Installer EXE - normal Windows setup wizard
echo   [3] Both
echo.
set /p CHOICE=Choose 1, 2 or 3 (default 1):
if "%CHOICE%"=="" set CHOICE=1
if not exist node_modules\electron-builder (
  echo First-time setup, installing build tools, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo [ERROR] Setup failed. Check your internet connection and try again. & pause & exit /b 1 )
)
if "%CHOICE%"=="1" call npm run dist
if "%CHOICE%"=="2" call npm run dist:installer
if "%CHOICE%"=="3" ( call npm run dist && call npm run dist:installer )
if errorlevel 1 ( echo [ERROR] Build failed. See the messages above. & pause & exit /b 1 )
echo.
echo ============================================
echo   Done! Your EXE is in the dist folder:
echo     Portable : dist\MuseDix-%VER%.exe
echo     Installer: dist\MuseDix-Setup-%VER%.exe
echo ============================================
if exist dist start "" dist
pause
