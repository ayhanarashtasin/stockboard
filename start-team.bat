@echo off
title StockBoard
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8780"
"..\scripts\coinmarketcap_client\.venv\Scripts\python.exe" server.py --team
pause
