@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Building FootballQuiz.exe ...
".venv\Scripts\pyinstaller.exe" --noconfirm FootballQuiz.spec
echo Done! Output: dist\FootballQuiz.exe
pause
