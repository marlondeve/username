# Stage 1: Build all workspaces (protocol, game-engine, server & Vite web bundle)
FROM node:22-slim AS builder

WORKDIR /app

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

# Copy workspace manifests first for efficient Docker layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/game-engine/package.json packages/game-engine/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm ci

# Copy source code, logos, and SQL migrations
COPY packages/ packages/
COPY apps/ apps/
COPY logos/ logos/
COPY migrations/ migrations/

RUN npm run build

# Stage 2: Lightweight production runtime image
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV PGLITE_DATA_DIR=/app/data/pgdata

COPY package.json package-lock.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/game-engine/package.json packages/game-engine/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm ci --omit=dev --workspace=@meritum/protocol --workspace=@meritum/game-engine --workspace=@meritum/server

COPY --from=builder /app/packages/protocol/dist ./packages/protocol/dist
COPY --from=builder /app/packages/game-engine/dist ./packages/game-engine/dist
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist
COPY --from=builder /app/logos ./logos
COPY --from=builder /app/migrations ./migrations

RUN mkdir -p /app/data/pgdata

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
