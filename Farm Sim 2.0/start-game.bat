@echo off
REM Farm Sim 2.0: double-click this file to play in your browser.
cd /d "%~dp0"

if not exist "node_modules" (
    echo Installing, first run only...
    call npm install
    if errorlevel 1 (
        echo.
        echo Install failed. Is Node.js installed?  https://nodejs.org
        pause
        exit /b 1
    )
)

echo.
echo Farm Sim 2.0 is starting at http://localhost:5180
echo Close this window to stop the game.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:5180"
call npm run dev
pause
