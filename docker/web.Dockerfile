# Multi-stage image for @serendeva/web (Next.js). STARTING POINT — refine before deploy.
# For a slim runtime, set `output: 'standalone'` in apps/web/next.config.ts.
FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @serendeva/web... build

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app ./
EXPOSE 3000
CMD ["pnpm", "--filter", "@serendeva/web", "start"]
