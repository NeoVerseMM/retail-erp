# Multi-stage production Dockerfile template for @retail-erp/api (NestJS 12 + Prisma 7)
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate

FROM base AS pruner
WORKDIR /app
COPY . .
RUN pnpm dlx turbo@2.11.13 prune @retail-erp/api --docker

FROM base AS builder
WORKDIR /app
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN if grep -qE '^\s*model\s+' apps/api/prisma/schema.prisma; then pnpm --filter @retail-erp/api exec prisma generate; fi
RUN pnpm --filter @retail-erp/api... build
RUN pnpm --filter @retail-erp/api --prod deploy /app/deployed

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S nodejs && adduser -S nestjs -G nodejs
COPY --from=builder --chown=nestjs:nodejs /app/deployed/package.json ./package.json
COPY --from=builder --chown=nestjs:nodejs /app/deployed/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/apps/api/dist ./dist
USER nestjs
EXPOSE 4000
CMD ["node", "dist/main.js"]
