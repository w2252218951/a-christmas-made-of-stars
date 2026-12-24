@echo off
setlocal
cd /d "%~dp0"
title A Christmas Made of Stars
py -3.11 -B "%~dp0server.py" %*
if errorlevel 1 pause
