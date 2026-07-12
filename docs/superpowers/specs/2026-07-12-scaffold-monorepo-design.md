# Design — Scaffold `serendeva-platform` monorepo (runnable, 3 apps)

**Date:** 2026-07-12
**Status:** Approved — in execution
**Tracker:** [`/PROGRESS.md`](../../../PROGRESS.md) (living checklist; keep it current)

## Goal

Turn the docs-only repo into a runnable Turborepo monorepo. Target developer loop:

```bash
corepack enable && pnpm install
docker compose up -d postgres redis
pnpm db:migrate && pnpm db:seed
pnpm dev            # api + web + mobile in watch mode
```

Everything is built strictly from the `AGENTS/` specs; no feature logic beyond a proof-of-life vertical slice (`/health`).

## Scope (approved)

- **Runnable full three-app skeleton**: API + web + mobile all boot/bundle.
- **Full Prisma schema** transcribed from `AGENTS/DATABASE_SCHEMA.md`, verified with an initial migration against local Postgres.
- Install dependencies and verify boots (mobile: install + typecheck + Metro bundle only — no simulator in headless env).

## Layers

1. **Foundation** — `pnpm-workspace.yaml`, `turbo.json`, root `package.json` (documented scripts, `packageManager: pnpm@9`), `.nvmrc`, `.npmrc`, `.gitignore`, `.env.example`, `commitlint.config.cjs`, Husky (`pre-commit` → lint-staged, `commit-msg` → commitlint).
2. **Shared packages** — `@serendeva/config` (ESLint flat + Prettier + tsconfig bases), `@serendeva/types` (Zod + `enums.ts` const objects + `contracts.ts` cross-repo schemas w/ `contractVersion`), `@serendeva/database` (full schema.prisma + PrismaClient export + `seed.ts`), `@serendeva/utils`, `@serendeva/api-client` (TanStack Query client + hook/key skeleton), `@serendeva/ui` (placeholder).
3. **apps/api (NestJS)** — `main.ts`/`app.module.ts` with helmet, CORS, `ValidationPipe`, `transform.interceptor` (`{success,data,meta}`), `all-exceptions.filter` (`{success,error:{...}}`), Swagger, `nestjs-pino` + redaction, throttler. `config/`, `infrastructure/` (live PrismaService; storage/queue/cache thin services). **Working `health` module**; all other module folders registered as thin stubs. Vitest.
4. **apps/web (Next.js 15)** — **placeholders + folder structure only (UI not finalized).** App Router landing + `(auth)` + `(dashboard)` route groups as bare placeholder pages; runtime plumbing (TanStack Query provider wired to `@serendeva/api-client`, CSS Modules setup) but no real UI.
5. **apps/mobile (Expo SDK 53)** — **placeholders + folder structure only (UI not finalized).** Expo Router `_layout` + `(auth)` + `(tabs)` as bare placeholder screens; runtime plumbing (Zustand stores, `services/api.ts`, Metro workspace config) but no real UI. Native AR JSI modules deferred (folders only).
6. **Docker / CI / hooks** — `docker-compose.yml` (`postgres:17` + `redis:7`), `docker-compose.prod.yml`, `docker/*.Dockerfile` + nginx, `.github/workflows/{ci,deploy-api,deploy-web}.yml`, CODEOWNERS, issue/PR templates.
7. **Install & verify** — pnpm install; compose up db+redis; prisma generate/migrate/seed; boot api (`/health`, `/health/ready`), boot web; typecheck + bundle mobile; `pnpm lint/build/test`.

## Resolved doc inconsistencies

- Testing is **Vitest** everywhere; the stray `apps/api/test/jest-e2e.json` in FOLDER_STRUCTURE §2 is superseded.
- `@serendeva/ui` ships as a **minimal placeholder** (full Tamagui compiler setup deferred to the first real shared component).

## Version targets (match the specs)

Node 22 LTS · pnpm 9 · Turborepo 2 · NestJS 11 · Prisma 7 · Next.js 15 · Expo SDK 53. Bumps are additive follow-ups.

## Non-goals

Feature implementation (auth flows, wardrobe CRUD, AI enqueue, etc.), native AR modules, production infra provisioning, GitHub branch-protection settings (manual follow-up).

## Verification & delivery

Work happens on `develop`. Each layer is verified before the next. Final report states exactly what booted vs. what was typecheck-only. `PROGRESS.md` is updated as the source of truth; stop for user review before merging to `main`.
