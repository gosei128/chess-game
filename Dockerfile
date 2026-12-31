# Stage 1: Build shared, client, and server workspaces (including native better-sqlite3)
FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/package.json
COPY client/package.json client/package.json
COPY server/package.json server/package.json

RUN npm ci

COPY shared shared
COPY client client
COPY server server

RUN npm run build && npm prune --omit=dev

# Stage 2: Minimal production runtime (zero build tools)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001
ENV DATA_FILE=/data/crown-duel.db
ENV BILLING_ENABLED=false
ENV UV_THREADPOOL_SIZE=4

RUN mkdir -p /data && chown -R node:node /data

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/package.json shared/package.json
COPY --from=builder /app/server/package.json server/package.json
COPY --from=builder /app/shared/dist shared/dist
COPY --from=builder /app/client/dist client/dist
COPY --from=builder /app/server/dist server/dist

USER node
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "server/dist/index.js"]
