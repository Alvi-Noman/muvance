# syntax=docker/dockerfile:1
# Muvance Script Studio (scripts.muvance.com). Build from the repository root:
#   docker build -f apps/scripts/Dockerfile -t muvance-scripts .

# ---- build: Next.js standalone output
FROM node:24-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/scripts/package.json apps/scripts/
RUN npm ci --ignore-scripts --include-workspace-root -w @muvance/scripts
COPY apps/scripts apps/scripts
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @muvance/scripts

# ---- runtime: Node + Chromium (for the Bangla PDFs)
FROM node:24-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-dejavu-core ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/scripts/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/scripts/.next/static ./apps/scripts/.next/static
COPY --from=build --chown=node:node /repo/apps/scripts/public ./apps/scripts/public
# Next's file tracing misses some of playwright-core's own files (browsers.json): ship all of it.
COPY --from=build --chown=node:node /repo/node_modules/playwright-core ./node_modules/playwright-core
# Database migrations run when the app starts.
COPY --from=build --chown=node:node /repo/apps/scripts/drizzle ./apps/scripts/drizzle
WORKDIR /app/apps/scripts
# Never run as root.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
