@echo off
REM NutriSense Backend — 최초 설치 스크립트 (Windows)
REM 처음 한 번만 실행하면 됩니다.

echo [1/4] Python 버전 확인...
python --version
if errorlevel 1 (
    echo ERROR: Python이 설치되어 있지 않습니다.
    echo https://www.python.org/downloads/ 에서 Python 3.11 이상을 설치하세요.
    pause
    exit /b 1
)

echo [2/4] 가상환경 생성...
python -m venv venv
if errorlevel 1 (
    echo ERROR: 가상환경 생성 실패
    pause
    exit /b 1
)

echo [3/4] 패키지 설치...
call venv\Scripts\activate.bat
pip install -r requirements.txt
if errorlevel 1 (
    echo ERROR: 패키지 설치 실패
    pause
    exit /b 1
)

echo [4/4] .env 파일 확인...
if not exist .env (
    echo .env 파일이 없습니다. .env.example 을 복사해서 만들어주세요:
    echo   copy .env.example .env
    echo 그 후 GOOGLE_APPLICATION_CREDENTIALS 경로를 Windows 경로로 수정하세요.
    pause
    exit /b 1
)

echo.
echo 설치 완료! start.bat 를 실행하세요.
pause
