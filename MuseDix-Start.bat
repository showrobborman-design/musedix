@echo off
title MuseDix
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Please install Node.js LTS from https://nodejs.org, then double-click this file again.
  pause
  exit /b 1
)
if not exist node_modules\electron (
  echo First-time setup, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo Setup failed. Please check your internet connection and try again. & pause & exit /b 1 )
)
call npm start
