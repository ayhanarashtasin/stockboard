@echo off
title StockBoard (Team)
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8780"
python server.py --team
pause
