@echo off
setlocal enableextensions
chcp 65001 >nul
cd /d "%~dp0"
title Deploy su GitHub e Vercel

echo === 0. Verifica repository Git ===
git rev-parse --is-inside-work-tree >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERRORE] Questa cartella non e' un repository Git (.git mancante^).
    echo Inizializza o collega il repository con:
    echo   git init ^&^& git remote add origin ^<URL-REPO-GITHUB^>
    pause
    exit /b 1
)

echo.
echo === 1. Verifica TypeScript e Build locale (Next.js) ===
call .\node_modules\.bin\tsc.cmd --noEmit
if %errorlevel% neq 0 (
    echo.
    echo [ERRORE] Controllo TypeScript fallito. Push annullato.
    pause
    exit /b 1
)

call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [ERRORE] Build locale Next.js fallita. Push annullato per non rompere Vercel.
    pause
    exit /b 1
)

echo.
echo === 2. Controllo file modificati ===
git status -s
set "HAS_CHANGES="
for /f "delims=" %%i in ('git status --porcelain') do set "HAS_CHANGES=1"
if not defined HAS_CHANGES (
    echo.
    echo Nessuna modifica locale da committare.
    set /p pushAnyway="Vuoi comunque eseguire git push? (s/N): "
    if /i not "%pushAnyway%"=="s" (
        pause
        exit /b 0
    )
    goto :do_push
)

echo.
set "msg="
set /p msg="Descrizione commit (premi Invio per usare data/ora): "
if "%msg%"=="" set "msg=Aggiornamento %date% %time:~0,5%"

echo.
echo === 3. Commit locale ===
git add -A
git commit -m "%msg%"
if %errorlevel% neq 0 (
    echo.
    echo [ERRORE] Commit non riuscito.
    pause
    exit /b 1
)

:do_push
echo.
echo === 4. Push su GitHub (avvia compilazione automatica su Vercel) ===
git push -u origin HEAD
if %errorlevel% neq 0 (
    echo.
    echo [ERRORE] Push non riuscito. Verifica remote, autenticazione GitHub o connessione.
    pause
    exit /b 1
)

echo.
echo [OK] Push completato! Vercel sta compilando e pubblicando la nuova versione.
pause
