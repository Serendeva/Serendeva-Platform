# Séréndeva Platform — Development Progress

> **Single source of truth for "where are we".** Update this file whenever you finish (or meaningfully advance) a unit of work. It is meant to be skimmed by humans and agents alike.
>
> **Rule for agents & contributors:** before starting work, read this file to find the next unchecked item; after finishing, tick the box, add a dated note in the Changelog, and bump _Last updated_. Keep checkboxes honest — only tick what is done **and verified**. See `AGENTS/AGENT_GUIDELINES.md` §2 and `CLAUDE.md`.

**Last updated:** 2026-07-12 · **Current phase:** Phase 0 — Monorepo scaffold · **Branch:** `develop`

**Legend:** `[ ]` todo · `[~]` in progress · `[x]` done & verified · `[-]` deferred / out of scope for now

---

## Phase 0 — Monorepo Scaffold (make the repo runnable)

Design spec: `docs/superpowers/specs/2026-07-12-scaffold-monorepo-design.md`

### 0.1 Docs & tracking
- [x] Adopt local self-hosted Postgres (dev + prod) — docs updated, merged to `main`
- [x] Scaffold spec written + `PROGRESS.md` created + guide docs updated (CLAUDE.md, AGENT_GUIDELINES.md)

### 0.2 Foundation & tooling (root)
- [x] `pnpm-workspace.yaml`, `turbo.json`, root `package.json` (scripts + `packageManager: pnpm@9`), root `tsconfig.json`
- [x] `.nvmrc`, `.npmrc` (hoisted for RN/Expo), `.gitignore`, root `.env.example`, `.prettierignore`, `CHANGELOG.md`, `LICENSE` (placeholder — choose license)
- [x] Husky (`pre-commit` → lint-staged) + `commit-msg` → commitlint; `commitlint.config.cjs`

### 0.3 Shared packages
- [x] `@serendeva/config` — ESLint flat (base/nest/react/next), Prettier, tsconfig bases
- [x] `@serendeva/types` — Zod schemas + `enums.ts` (const objects) + `contracts.ts` (cross-repo, `contractVersion`) + `api.ts` envelope
- [x] `@serendeva/database` — **full Prisma schema** from `DATABASE_SCHEMA.md` (32 models/enums), client export, `seed.ts` *(migration verified in 0.8)*
- [x] `@serendeva/utils`
- [x] `@serendeva/api-client` — fetch client + query key factory + hook skeleton
- [x] `@serendeva/ui` — placeholder (Tamagui deferred)

### 0.4 apps/api — NestJS (boots) *(files written; boot verified in 0.8)*
- [x] `main.ts` + `app.module.ts` + global setup (helmet, CORS, ValidationPipe, Swagger, pino, throttler)
- [x] `common/` — transform interceptor (`{success,data,meta}`, health bypassed), all-exceptions filter, zod pipe, decorators, guards, constants
- [x] `config/` typed config module (app/database/redis/storage/jwt)
- [x] `infrastructure/` — live PrismaService; storage/queue/cache thin services
- [x] `health` module — `/health`, `/health/ready` (Postgres `SELECT 1` + Redis `PING`)
- [x] Module stubs registered: auth, user, wardrobe, avatar, outfit, calendar, vendor, analytics, size, notification, admin
- [x] Vitest configured (unit response.util spec + health e2e)

### 0.5 apps/web — Next.js 15 (boots) — **placeholders only, UI not finalized** *(boot verified in 0.8)*
- [x] App Router folder structure: landing, `(auth)` login/register, `(dashboard)` overview/catalog/[id]/analytics/settings/api-keys — bare placeholder pages
- [x] Runtime plumbing only: TanStack Query provider wired to `@serendeva/api-client` (`lib/api.ts`); CSS Modules setup
- [-] Actual UI/screens — **deferred until designs are finalized**

### 0.6 apps/mobile — Expo SDK 53 (bundles) — **placeholders only, UI not finalized** *(typecheck/bundle verified in 0.8)*
- [x] Expo Router folder structure: `_layout`, `(auth)` login/register, `(tabs)` wardrobe/outfits/try-on/calendar/profile — bare placeholder screens
- [x] Runtime plumbing only: Zustand stores (auth/ui), `services/api.ts`, Metro workspace config, babel/app.json
- [-] Actual UI/screens — **deferred until designs are finalized**
- [-] Native AR JSI modules (Kotlin/Swift) — Stage 2

### 0.7 Docker / CI / hooks
- [x] `docker-compose.yml` (`postgres:17` + `redis:7`, named volumes) + `docker-compose.prod.yml` (starting point)
- [x] `docker/{api,web}.Dockerfile` + `nginx/nginx.conf` (starting points — image builds not verified this pass)
- [x] `.github/workflows/` (ci with postgres+redis services; deploy-api/web stubs) + CODEOWNERS + PR/issue templates
- [x] Husky hooks (done in 0.2)

### 0.8 Install & verify
- [ ] `corepack enable` + `pnpm install` clean
- [ ] `docker compose up -d postgres redis`; `pnpm db:generate` + `pnpm db:migrate` + `pnpm db:seed`
- [ ] API boots; `GET /health` + `/health/ready` return ok
- [ ] Web boots (`next dev`)
- [ ] Mobile: typecheck + Metro bundle OK (simulator not run in this env)
- [ ] `pnpm lint`, `pnpm build`, `pnpm test` green

**Phase 0 exit criteria:** `pnpm install && docker compose up -d && pnpm db:migrate && pnpm dev` yields a booting API (+ `/health`), a booting web portal, and a bundling mobile app, with the full schema migrated.

---

## Phase 1 — Core consumer backend (first real features)

> Not started. Ordered by dependency. Each becomes its own spec → plan → PR.

- [ ] **Auth** — register/login, JWT access + rotating hashed refresh tokens (familyId reuse detection), guards (`SECURITY.md`, `API_DESIGN.md`)
- [ ] **User & body metrics** — profile CRUD, consumer-private body metrics (isolation enforced)
- [ ] **Storage** — R2 upload pipeline (record-before-object, magic-byte + `sharp` re-encode, key-not-URL, signed URLs)
- [ ] **Wardrobe** — garment CRUD + `garment:process` enqueue + idempotent result handling
- [ ] **Avatar** — `avatar:generate` enqueue + status
- [ ] **Outfit** — recommendation strategies + `outfit:recommend` enqueue
- [ ] **Calendar** — events + Google Calendar integration
- [ ] **Notifications** — WebSocket gateway + push
- [ ] Cross-repo contract: publish JSON Schema for `serendeva-ai` (CI step)

## Phase 2 — B2B & mobile UX

- [ ] Vendor management + catalog
- [ ] Analytics (k=20 anonymization)
- [ ] Size mapping/recommendation
- [ ] Web dashboard real screens; mobile wardrobe/try-on/AR

---

## Changelog

- **2026-07-12** — Switched dev/prod DB to self-hosted Postgres (merged to `main`). Started Phase 0 scaffold on `develop`: wrote design spec, created this tracker, updated guide docs.
