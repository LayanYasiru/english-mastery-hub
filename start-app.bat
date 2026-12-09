@echo off
title English Mastery Hub
cd /d "%~dp0"
echo Starting Interactive English Mastery Hub on http://localhost:8765 ...
echo Keep this window open while practicing. Press Ctrl+C to stop.
start "" http://localhost:8765
python -m http.server 8765 --directory app
pause
