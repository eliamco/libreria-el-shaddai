@echo off
rem Enciende el panel de prueba en esta computadora. No sube nada a internet.
cd /d "%~dp0"
set CI=1
where node >nul 2>nul || (echo Falta Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo. & pause & exit /b 1)
if exist node_modules\.bin\wrangler.cmd goto instalado
echo Instalando herramientas. Puede tardar varios minutos, no cierres esta ventana.
if exist node_modules rmdir /s /q node_modules
call npm install || goto error
if not exist node_modules\.bin\wrangler.cmd goto error
:instalado
if not exist .wrangler\base-lista if exist .wrangler\state rmdir /s /q .wrangler\state
rem Pone al dia la estructura de la base sin borrar lo que ya tiene.
call npm run base:crear || goto error
if exist .wrangler\base-lista goto encender
if not exist salida\datos.sql call npm run importar || goto error
call npm run base:cargar || goto error
echo lista> .wrangler\base-lista
:encender
rem Usuarios de prueba (solo en esta computadora). Se puede repetir sin borrar nada.
call npm run usuarios:prueba || goto error
set CI=
start "" cmd /c "timeout /t 8 >nul & start http://localhost:8787"
echo.
echo Panel encendido en http://localhost:8787  -  Para apagarlo, cierra esta ventana.
call npm run dev
:error
echo.
echo Algo fallo. Toma una captura de esta ventana.
pause
