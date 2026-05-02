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

REM Cloudflare quick tunnel — 재시작 시마다 *.trycloudflare.com URL이 바뀝니다.
REM 콘솔에 출력된 URL을 nutriSenseApp/.env.local 의 EXPO_PUBLIC_BACKEND_API_URL 에 붙여넣고 Metro를 --clear 로 재시작하세요.
start "NutriSense cloudflared" cmd /k "cloudflared tunnel --url http://localhost:8000"

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
