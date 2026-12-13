# ============================================================================
# RainGutters Cloud API - Multi-stage Dockerfile (Development & Dokploy Prod)
# Build context: repository root (.)
# ============================================================================

FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

# ----------------------------------------------------------------------------
# Dependencies stage (installs npm workspaces deterministically)
# ----------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/migrator/package.json packages/migrator/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/desktop/package.json apps/desktop/package.json
RUN npm ci

# ----------------------------------------------------------------------------
# Development stage (used with bind mount + named node_modules volume on Windows)
# ----------------------------------------------------------------------------
FROM deps AS dev
COPY packages/database/prisma packages/database/prisma
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma

ENV NODE_ENV=development \
    PORT=3000 \
    API_HOST=0.0.0.0 \
    CHOKIDAR_USEPOLLING=true \
    WATCHPACK_POLLING=true

EXPOSE 3000

CMD ["sh", "-c", "npm --workspace=@raingutters/database run generate && npm --workspace=@raingutters/shared run build && npm --workspace=@raingutters/database run build && npm --workspace=@raingutters/api run dev"]

# ----------------------------------------------------------------------------
# Production builder stage (cache-busted via BUILD_VERSION)
# ----------------------------------------------------------------------------
FROM deps AS builder
ARG BUILD_VERSION=1
RUN echo "RainGutters API Build Version: ${BUILD_VERSION}"

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/database packages/database
COPY packages/migrator packages/migrator
COPY apps/api apps/api
COPY apps/desktop apps/desktop

RUN npm run db:generate && npm run build

# ----------------------------------------------------------------------------
# Lean production runtime stage (Dokploy)
# ----------------------------------------------------------------------------
FROM base AS prod
ENV NODE_ENV=production \
    PORT=3000 \
    API_HOST=0.0.0.0

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/database/package.json ./packages/database/package.json
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/database/prisma ./packages/database/prisma
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "apps/api/dist/index.js"]
