FROM node:26-alpine AS base
WORKDIR /app
# Node 25+ no longer ships corepack; it reads the pnpm version from `packageManager`.
RUN npm install --global corepack@0.37.0 && corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Fetches the pnpm of `packageManager`, and its native binary, once for every
# stage built on this one.
RUN corepack install && pnpm --version

FROM base AS builder
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run db:generate
RUN pnpm run build

FROM base AS deps
# Production dependencies only; `prepare` (husky) is a dev-only script.
# `--ignore-scripts` also skips the download of Prisma's schema engine, which
# `migrate deploy` runs, so that one script is run after. It hides a failed
# download, so `ls` fails the build when the engine isn't there.
RUN pnpm install --frozen-lockfile --prod --ignore-scripts \
  && pnpm rebuild @prisma/engines \
  && ls node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines/schema-engine-*

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# The Prisma CLI would ask its servers for a newer version on every start.
ENV CHECKPOINT_DISABLE=1
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/src/infra/prisma/schema.prisma ./src/infra/prisma/schema.prisma
COPY --from=builder --chown=node:node /app/src/infra/prisma/migrations ./src/infra/prisma/migrations
COPY --from=builder --chown=node:node /app/src/config/config.ts ./src/config/config.ts
COPY --from=builder --chown=node:node /app/prisma.config.ts /app/package.json ./
COPY --from=builder --chown=node:node /app/scripts/docker-start.sh ./scripts/docker-start.sh
USER node
# Liveness only: `/health` never asks the database, so an outage of the database
# doesn't get the app restarted. `-Y off` keeps a proxy variable out of it.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 \
  CMD wget -q -Y off -T 4 -O /dev/null "http://127.0.0.1:$PORT/health"
CMD ["sh", "scripts/docker-start.sh"]
