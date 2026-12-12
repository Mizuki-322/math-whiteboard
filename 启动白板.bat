@echo off
chcp 65001 >nul
cd /d "%~dp0"

py -3 -c "import sys; sys.exit(sys.version_info.major != 3)" >nul 2>nul
if not errorlevel 1 (
    py -3 "%~dp0serve.py"
    goto done
)

python -c "import sys; sys.exit(sys.version_info.major != 3)" >nul 2>nul
if not errorlevel 1 (
    python "%~dp0serve.py"
    goto done
)

echo Python 3 is required. Install Python 3 and run this file again.
pause
exit /b 1

:done
if errorlevel 1 pause
