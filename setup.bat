@echo off
cd /d "%~dp0"
python tools\setup_wizard.py %*
if errorlevel 1 pause
