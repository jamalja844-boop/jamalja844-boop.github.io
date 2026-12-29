# CLEAN CRM PRO: één image voor de webserver, de achtergrondserver en het beheer.
ARG BASIS=ubuntu:24.04
FROM node:22-trixie-slim AS node
ENV NEXT_TELEMETRY_DISABLED=1 npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false
WORKDIR /app
COPY package.json package-lock.json ./

# Alleen wat er in gebruik nodig is
FROM node AS pakketten
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=ca if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --omit=dev --ignore-scripts \
  && rm -rf node_modules/@next/swc-* node_modules/prisma node_modules/@prisma/engines* node_modules/@prisma/studio-core node_modules/@prisma/dev node_modules/@prisma/fetch-engine node_modules/@prisma/get-platform node_modules/typescript node_modules/@electric-sql node_modules/effect node_modules/lucide-react node_modules/@img/*musl* node_modules/@types \
  && find node_modules -type f \( -name "*.map" -o -name "*.d.ts" -o -name "*.d.mts" -o -name "*.d.cts" \) -delete

FROM node AS bouw
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=ca if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; PRISMA_SKIP_POSTINSTALL_GENERATE=1 npm ci --ignore-scripts
COPY . .
RUN mkdir -p public && npx prisma generate && npx next build && npm run build:worker

FROM ${BASIS} AS programma
# LibreOffice maakt PDF's van de Word-sjablonen, ffmpeg de video's, de databaseclient de back-ups.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates tzdata tini libstdc++6 libatomic1 postgresql-client-16 libreoffice-writer-nogui fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea ffmpeg \
  && fc-cache -f && rm -rf /var/lib/apt/lists/* && groupadd -g 10001 clean && useradd -u 10001 -g 10001 -M -d /tmp -s /usr/sbin/nologin clean
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=bouw /app/.next/standalone/server.js /app/.next/standalone/package.json ./
COPY --from=pakketten /app/node_modules ./node_modules
COPY --from=bouw /app/.next/standalone/.next ./.next
COPY --from=bouw /app/.next/static ./.next/static
COPY --from=bouw /app/public ./public
COPY --from=bouw /app/assets ./assets
COPY --from=bouw /app/dist ./dist
COPY --from=bouw /app/prisma/migrations ./prisma/migrations
COPY scripts/start.sh scripts/hartslag.mjs ./scripts/
RUN test -f server.js && test -f dist/worker.mjs && test -f dist/cli.mjs && chmod 755 scripts/start.sh && mkdir -p .next/cache /data && chown clean:clean .next/cache /data
ARG VERSIE=onbekend
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=Europe/Amsterdam HOSTNAME=0.0.0.0 PORT=3100 DATA_DIR=/data TMPDIR=/data/tmp HOME=/tmp APP_VERSION=${VERSIE}
USER clean
EXPOSE 3100
ENTRYPOINT ["/usr/bin/tini", "--", "/app/scripts/start.sh"]
CMD ["node", "server.js"]
