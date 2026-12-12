@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
if not exist "package.json" goto wrongfolder
node -e "const p=require('./package.json');if(p.name!=='xhs-writing-workbench-showcase')process.exit(1)" >nul 2>&1
if errorlevel 1 goto wrongfolder
if not exist "node_modules\vite\bin\vite.js" (
  echo Dependencies missing. Run npm ci in this folder first.
  goto stop
)
if not exist "data\showcase.sqlite" (
  echo Demo database missing. No database will be created or changed.
  echo Run npm run demo:init separately if needed.
  goto stop
)
powershell -NoProfile -Command "$p=Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -in 5183,5184 }; if($p){exit 1}else{exit 0}"
if errorlevel 1 (
  echo Port 5183 or 5184 is occupied, or port check failed.
  echo Close existing workbench services safely before launching.
  goto stop
)
start "XHS Showcase Backend" cmd /d /k "npm run api"
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-RestMethod 'http://127.0.0.1:5184/api/health' -TimeoutSec 2; if($r.ok -and $r.mode -eq 'shadow' -and $r.database -eq 'showcase.sqlite'){exit 0}}catch{};Start-Sleep -Milliseconds 500};exit 1"
if errorlevel 1 (
  echo Backend health check failed. Inspect backend window.
  goto stop
)
start "XHS Showcase Frontend" cmd /d /k "npm run dev"
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest 'http://127.0.0.1:5183/' -UseBasicParsing -TimeoutSec 2; if($r.StatusCode -eq 200){exit 0}}catch{};Start-Sleep -Milliseconds 500};exit 1"
if errorlevel 1 (
  echo Frontend not ready. Inspect frontend window.
  goto stop
)
start "" "http://127.0.0.1:5183/"
exit /b 0
:wrongfolder
echo Put this file in the XHS Showcase folder next to package.json.
:stop
pause
exit /b 1
