FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
      ffmpeg espeak-ng fonts-noto-core libraqm0 \
 && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH

WORKDIR /srv/backend
COPY backend/requirements.txt .
RUN pip install -r requirements.txt
COPY backend/ .
COPY skills/ /srv/skills/

RUN useradd --create-home --uid 10001 studio && mkdir -p /srv/backend/data/media && chown -R studio /srv/backend/data
USER studio
ENV SKILLS_DIR=/srv/skills MEDIA_DIR=/srv/backend/data/media
EXPOSE 8000
# Migraties draaien bij iedere start (idempotent), daarna de API.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
