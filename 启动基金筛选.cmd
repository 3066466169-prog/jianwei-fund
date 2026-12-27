@echo off
cd /d "%~dp0"
title Jianwei Fund
node server.mjs --open
if errorlevel 1 pause
