# NutriSense backend — production image (B004).
#
# Multi-stage so the runtime layer doesn't carry build deps.
# Targets python 3.11 (matches venv on dev machines) on slim Debian.

# ─── builder ───
FROM python:3.11-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /build
COPY requirements.txt .
RUN pip install --upgrade pip && \
    pip install --prefix=/install -r requirements.txt

# ─── runtime ───
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

# libstdc++6 needed by some google-cloud wheels; ca-certificates for HTTPS.
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        libstdc++6 && \
    rm -rf /var/lib/apt/lists/* && \
    useradd --create-home --shell /bin/bash app

COPY --from=builder /install /usr/local
WORKDIR /app
COPY app ./app
RUN chown -R app:app /app
USER app

EXPOSE 8000

# uvicorn directly (no --reload). PORT honored so the same image runs on
# Fly.io (port 8000), Render (port from $PORT env), Cloud Run (port from
# $PORT env), Railway, etc. Workers tuned for small instance — bump for
# multi-CPU plans.
CMD ["sh", "-c", "if [ -n \"$GOOGLE_APPLICATION_CREDENTIALS_JSON\" ]; then echo \"$GOOGLE_APPLICATION_CREDENTIALS_JSON\" > /tmp/gcp.json && export GOOGLE_APPLICATION_CREDENTIALS=/tmp/gcp.json; fi && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 2"]
