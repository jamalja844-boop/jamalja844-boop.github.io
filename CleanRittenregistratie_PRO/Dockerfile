# CLEAN RITTENREGISTRATIE PRO - container (webinterface + API). Database: zie docker-compose.yml.
FROM node:24-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
COPY tests/rit-scenarios.json /src/tests/
RUN npm run build

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client tesseract-ocr tesseract-ocr-nld tesseract-ocr-eng && rm -rf /var/lib/apt/lists/* \
 && useradd -r -u 10001 -m clean && mkdir /data && chown clean /data
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=web /src/backend/web ./web
USER clean
EXPOSE 8130
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8130/api/health')"
CMD ["sh", "-c", "python -m app.manage init-db && exec uvicorn app.main:app --host 0.0.0.0 --port 8130 --proxy-headers"]
