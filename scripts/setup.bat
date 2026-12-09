@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0.."

if not exist ".venv\Scripts\python.exe" (
    set "PY_CMD="
    where.exe py >nul 2>&1
    if !ERRORLEVEL! equ 0 (
        py -3 -V >nul 2>&1
        if !ERRORLEVEL! equ 0 set "PY_CMD=py -3"
    )
    if not defined PY_CMD (
        where.exe python >nul 2>&1
        if !ERRORLEVEL! equ 0 set "PY_CMD=python"
    )
    if not defined PY_CMD (
        echo Python was not found in PATH. >&2
        exit /b 1
    )
    echo Creating virtual environment with !PY_CMD!...
    !PY_CMD! -m venv .venv
    if !ERRORLEVEL! neq 0 exit /b !ERRORLEVEL!
)

echo Installing Python dependencies...
".venv\Scripts\python.exe" -m pip install -r requirements-dev.txt
if !ERRORLEVEL! neq 0 exit /b !ERRORLEVEL!

where.exe npm >nul 2>&1
if !ERRORLEVEL! equ 0 (
    echo Installing frontend dependencies...
    call npm --prefix frontend install
    if !ERRORLEVEL! neq 0 exit /b !ERRORLEVEL!

    echo Building frontend assets...
    call npm --prefix frontend run build
    if !ERRORLEVEL! neq 0 exit /b !ERRORLEVEL!
) else (
    if exist "frontend\dist\index.html" (
        echo Node.js / npm not found; using prebuilt frontend\dist assets.
    ) else (
        echo Node.js / npm is required to build frontend assets. >&2
        exit /b 1
    )
)

echo.
echo GeoScope Patch Detector is ready. Start it with scripts\start.bat
