# syntax=docker/dockerfile:1
# AI Video Studio Pro: one image for the API (which also serves the web app) and the worker.

FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim AS app
ARG VERSION=dev
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AVS_DATA_DIR=/data AVS_ENVIRONMENT=production HF_HOME=/data/huggingface
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg espeak-ng fonts-dejavu-core curl \
 && apt-get clean && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 1000 avs && mkdir -p /data && chown avs /data
WORKDIR /app
COPY backend/pyproject.toml ./
COPY backend/app ./app
# Piper (Dutch and other neural voices) and faster-whisper (subtitle timing) run free on the CPU.
RUN pip install ".[whisper,piper]"
COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY backend/workflows ./workflows
COPY backend/plugins ./plugins
COPY --from=web /web/dist ./static
LABEL org.opencontainers.image.title="AI Video Studio Pro" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.source="https://github.com/jamalja844-boop/ai-video-studio-pro"
USER avs
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS http://localhost:8000/api/health || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
