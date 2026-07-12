# Multi-stage image for @serendeva/api (pnpm + Turborepo monorepo).
# STARTING POINT — not built/verified in the scaffold pass; refine before first deploy.
FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
# OpenSSL is needed by Prisma's engine at runtime.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @serendeva/api... build
# Produce an isolated, prod-only deployment for the API.
RUN pnpm --filter @serendeva/api deploy --prod --legacy /app/out

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/out ./
EXPOSE 3001
CMD ["node", "dist/main.js"]
