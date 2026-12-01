@echo off
setlocal
cd /d "%~dp0"
title PayScope - SF Salary Estimator

rem ---- make sure .venv exists AND is allowed to run ----
rem (Windows Smart App Control blocks uv's unsigned venv launcher, so the venv is
rem  always created with "python -m venv", and rebuilt if Windows blocks it.)
if exist ".venv\Scripts\python.exe" (
    .venv\Scripts\python.exe -c "pass" >nul 2>nul
    if errorlevel 1 (
        echo [setup] The existing .venv cannot run here ^(blocked or broken^) - rebuilding it...
        rmdir /s /q .venv
    )
)

if not exist ".venv\Scripts\python.exe" (
    echo [setup] Creating virtual environment in .venv ...
    set "BASEPY="
    where uv >nul 2>nul
    if not errorlevel 1 (
        for /f "delims=" %%P in ('uv python find 3.12 2^>nul') do set "BASEPY=%%P"
        if not defined BASEPY (
            uv python install 3.12 || goto :fail
            for /f "delims=" %%P in ('uv python find 3.12') do set "BASEPY=%%P"
        )
    )
    if not defined BASEPY (
        where py >nul 2>nul && for /f "delims=" %%P in ('py -3.12 -c "import sys;print(sys.executable)" 2^>nul') do set "BASEPY=%%P"
    )
    if not defined BASEPY set "BASEPY=python"
    call :mkvenv || goto :fail
)

echo.
rem Picks a free port (8000 or the next free one), starts the server and
rem opens the browser once THIS API answers /health.
.venv\Scripts\python.exe -m app.launcher
if errorlevel 1 goto :fail
goto :eof

:mkvenv
echo [setup] Using Python: %BASEPY%
"%BASEPY%" -m venv .venv || exit /b 1
where uv >nul 2>nul
if not errorlevel 1 (
    uv pip install --python .venv\Scripts\python.exe -r requirements.txt || exit /b 1
) else (
    .venv\Scripts\python.exe -m pip install --upgrade pip
    .venv\Scripts\python.exe -m pip install -r requirements.txt || exit /b 1
)
exit /b 0

:fail
echo.
echo [error] Something went wrong. Read the messages above.
pause
exit /b 1
