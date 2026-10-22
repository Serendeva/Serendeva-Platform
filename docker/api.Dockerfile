# Images for @serendeva/api (pnpm + Turborepo monorepo). Targets:
#   runtime (default)  the API/worker process, non-root, no dev dependencies
#   migrate            one-shot `prisma migrate deploy`, run before the new API starts
# Build from the repo root: docker build -f docker/api.Dockerfile --target runtime .
FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
# OpenSSL is needed by Prisma's engine at runtime.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
# The root `prepare` script installs git hooks; there is no .git here.
ENV HUSKY=0
COPY . .
RUN pnpm install --frozen-lockfile --filter "@serendeva/api..."
RUN pnpm --filter "@serendeva/api..." build
# Isolated, prod-only deployment of the API (pnpm 9: `deploy` copies workspace packages, dist included).
RUN pnpm --filter @serendeva/api deploy --prod /out/api-full
# A deploy reinstalls node_modules without a generated Prisma client, and the prod tree has no prisma CLI:
# generate with the workspace CLI, pointed at the deployed schema, so the client lands in the deployed tree.
RUN pnpm --filter @serendeva/database exec prisma generate \
    --schema /out/api-full/node_modules/@serendeva/database/prisma/schema.prisma
# Only what runs: compiled output, dependencies, manifest (no api src/ or configs; workspace packages
# bring along whatever their `files` allow).
RUN mkdir /out/api && cd /out/api-full && cp -r dist node_modules package.json /out/api/
# One-shot migrator: the database package with the prisma CLI (a dev dependency, hence no --prod).
RUN pnpm --filter @serendeva/database deploy /out/migrate

FROM base AS migrate
ENV NODE_ENV=production
# Root-owned and read-only to the runtime user: a compromised process cannot rewrite its own code.
COPY --from=build /out/migrate /app
WORKDIR /app
USER node
CMD ["npx", "--no-install", "prisma", "migrate", "deploy"]

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /out/api /app
USER node
EXPOSE 3001
# /health is liveness (no dependencies); readiness is /health/ready.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
