@echo off
REM NutriSense Backend — 서버 시작 스크립트 (Windows)

cd /d "%~dp0"

if not exist venv (
    echo 가상환경이 없습니다. setup.bat 를 먼저 실행하세요.
    pause
    exit /b 1
)

if not exist .env (
    echo .env 파일이 없습니다. setup.bat 를 먼저 실행하세요.
    pause
    exit /b 1
)

call venv\Scripts\activate.bat

echo NutriSense Backend API 시작 중...
echo API 문서:  http://localhost:8000/docs
echo 종료: Ctrl+C
echo.

start "NutriSense ngrok" cmd /k "ngrok http --domain=bash-naturist-humble.ngrok-free.dev 8000"

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
