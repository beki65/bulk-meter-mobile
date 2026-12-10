@echo off
title Water Utility Server - %COMPUTERNAME%
color 0A

echo ========================================
echo   Water Utility Server
echo   Computer: %COMPUTERNAME%
echo ========================================
echo.

echo [1/3] Checking if discovery-server.js exists...
if not exist "discovery-server.js" (
    echo ❌ discovery-server.js not found!
    echo Please create discovery-server.js first.
    pause
    exit /b 1
)
echo ✅ discovery-server.js found

echo.
echo [2/3] Starting Discovery Server on port 3001...
start "Discovery Server" cmd /c "node discovery-server.js"

timeout /t 2 /nobreak > nul

echo.
echo [3/3] Starting Main Backend on port 8000...
echo.
echo ========================================
echo   Both servers are running!
echo   Discovery: http://localhost:3001/api/discover
echo   Main API: http://localhost:8000/api
echo ========================================
echo.
echo Press Ctrl+C to stop the main server
echo The discovery server will close automatically
echo.

node server.js

pause