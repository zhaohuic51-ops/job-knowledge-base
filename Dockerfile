FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM node:20-alpine AS runner
WORKDIR /app
RUN corepack enable
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=base /app/package.json ./package.json
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/.next ./.next
COPY --from=base /app/public ./public
COPY --from=base /app/db ./db
COPY --from=base /app/data ./data-seed
COPY --from=base /app/middleware.ts ./middleware.ts
COPY --from=base /app/next.config.ts ./next.config.ts
COPY scripts/docker-entrypoint.sh ./docker-entrypoint.sh
COPY scripts/backup-db.sh ./scripts/backup-db.sh
COPY scripts/restore-db.sh ./scripts/restore-db.sh
RUN chmod +x ./docker-entrypoint.sh ./scripts/backup-db.sh ./scripts/restore-db.sh

EXPOSE 3000
CMD ["sh", "./docker-entrypoint.sh"]
