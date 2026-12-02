@echo off
title MERITUM MARKET CONQUERORS - Servidor para XAMPP
cd /d "%~dp0"

echo =============================================================
echo   MERITUM MARKET CONQUERORS — Ejecucion con XAMPP
echo =============================================================
echo.

if not exist "apps\server\dist\index.js" (
  echo [1/2] Compilando proyecto por primera vez...
  call npm.cmd run build
  if errorlevel 1 (
    echo ERROR: Fallo la compilacion.
    pause
    exit /b 1
  )
)

echo [OK] Asegurate de tener Apache encendido en el Panel de Control de XAMPP.
echo.
echo URLs disponibles a traves de XAMPP (puerto 80):
echo   - Pantalla 3D:     http://localhost/username/display
echo   - Administracion:  http://localhost/username/admin
echo   - Banca:           http://localhost/username/bank
echo   - Jugadores:       http://localhost/username/play?join=MERITUM
echo.
echo (Manten esta ventana abierta mientras se juega la partida.)
echo =============================================================
echo.

node apps\server\dist\index.js
pause
