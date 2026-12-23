@echo off
cd /d "%~dp0"
echo Starting CaptionCraft (100%% Client-Side Caption Studio)...
start "" http://localhost:5173
npm run dev
