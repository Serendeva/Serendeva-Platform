# Séréndeva — Monorepo Folder Structure

> Complete directory layout for the `serendeva-platform` Turborepo monorepo (core backend, web, mobile, shared packages).
>
> **Scope note.** The **AI/Python code is NOT in this monorepo** — the worker *and* the FIM model both live in a single separate repository (`serendeva-ai`) on its own droplet. This document covers only `serendeva-platform`. That repo's internal layout is reproduced in §3 for reference only; the authoritative version lives in that repo. See [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md).

---

## 1. Root Layout

```
serendeva-platform/
│
├── apps/                              # Deployable applications (this repo)
│   ├── api/                           # NestJS backend (core API gateway)
│   ├── web/                           # Next.js: marketing landing page + vendor portal (vendors only)
│   └── mobile/                        # Expo (prebuild) + React Navigation consumer app
│                                      # NOTE: all AI/Python (worker + FIM) is a
│                                      #       SEPARATE repo, not an app here (serendeva-ai)
│
├── packages/                          # Shared libraries
│   ├── database/                      # Prisma schema, client, migrations
│   ├── types/                         # Shared TypeScript types & Zod schemas
│   ├── utils/                         # Common utility functions
│   ├── api-client/                    # TanStack Query hooks & API client
│   ├── config/                        # Shared ESLint, Prettier, TS configs
│   └── ui/                            # Design tokens (tokens/), contrast rules (contrast/), CSS generator (css/); no components, no Tamagui
│
├── docker/                            # Docker configurations (this repo only)
│   ├── api.Dockerfile
│   ├── web.Dockerfile                 # worker/FIM Dockerfiles live in serendeva-ai
│   └── nginx/
│       └── nginx.conf
│
├── infra/                             # Infrastructure as Code (droplets, firewall, DNS)
│   └── README.md                      # + secret-rotation runbook
│
├── docs/                              # Project documentation
│   ├── adr/                           # Architecture Decision Records
│   └── api/                           # API documentation exports
│
├── AGENTS/                            # AI agent context documents
│   ├── PROJECT_IDEA.md
│   ├── SYSTEM_ARCHITECTURE.md
│   ├── TECH_STACK.md
│   ├── SECURITY.md
│   ├── CODE_STANDARDS.md
│   ├── AGENT_GUIDELINES.md
│   ├── FOLDER_STRUCTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── API_DESIGN.md
│   ├── REPOSITORY_MANAGEMENT.md       # Multi-repo GitHub management & maintenance
│   ├── CONTRACTS_AND_EVENTS.md        # Canonical name/payload registry (queues, jobs, WS, R2, Redis)
│   ├── OPERATIONS_AND_RELIABILITY.md  # Latency budgets, observability, failure handling, DR
│   └── DATA_LIFECYCLE.md              # Retention, privacy pipeline, DB↔R2 consistency
│
├── .github/                           # GitHub configuration
│   ├── workflows/
│   │   ├── ci.yml                     # Lint, test, build pipeline
│   │   ├── deploy-api.yml            # API deployment (Droplet A)
│   │   └── deploy-web.yml            # Web portal deployment (Droplet A)
│   │                                 # (worker/FIM deploy pipelines live in serendeva-ai)
│   ├── CODEOWNERS
│   ├── ISSUE_TEMPLATE/
│   └── PULL_REQUEST_TEMPLATE.md
│
├── .husky/                            # Git hooks
│   ├── pre-commit                     # lint-staged
│   └── commit-msg                     # commitlint
│
├── docker-compose.yml                 # Local dev stack — self-hosted Postgres + Redis (see TECH_STACK §2.1)
├── docker-compose.prod.yml            # Production stack (incl. Postgres on Droplet A)
├── turbo.json                         # Turborepo pipeline config
├── pnpm-workspace.yaml                # pnpm workspace definition
├── package.json                       # Root package.json
├── .gitignore
├── .env.example                       # Environment variable template
├── CHANGELOG.md
├── LICENSE
└── README.md
```

---

## 2. `apps/api/` — NestJS Backend (Detailed)

```
apps/api/
├── src/
│   ├── modules/                       # Feature modules (DDD bounded contexts)
│   │   │
│   │   ├── auth/                      # Authentication & authorization
│   │   │   ├── auth.module.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── strategies/
│   │   │   │   ├── jwt.strategy.ts
│   │   │   │   ├── jwt-refresh.strategy.ts
│   │   │   │   └── google-oauth.strategy.ts
│   │   │   ├── guards/
│   │   │   │   ├── jwt-auth.guard.ts
│   │   │   │   └── roles.guard.ts
│   │   │   ├── dto/
│   │   │   │   ├── login.dto.ts
│   │   │   │   ├── register.dto.ts
│   │   │   │   └── auth-response.dto.ts
│   │   │   └── __tests__/
│   │   │       ├── auth.service.spec.ts
│   │   │       └── auth.controller.spec.ts
│   │   │
│   │   ├── user/                      # User profile & body metrics
│   │   │   ├── user.module.ts
│   │   │   ├── user.controller.ts
│   │   │   ├── user.service.ts
│   │   │   ├── dto/
│   │   │   │   ├── update-profile.dto.ts
│   │   │   │   ├── update-body-metrics.dto.ts
│   │   │   │   └── user-response.dto.ts
│   │   │   └── __tests__/
│   │   │
│   │   ├── wardrobe/                  # Digital wardrobe management
│   │   │   ├── wardrobe.module.ts
│   │   │   ├── wardrobe.controller.ts
│   │   │   ├── wardrobe.service.ts
│   │   │   ├── wardrobe.repository.ts  # Complex queries
│   │   │   ├── processors/
│   │   │   │   └── garment-process.processor.ts
│   │   │   ├── dto/
│   │   │   │   ├── create-garment.dto.ts
│   │   │   │   ├── update-garment.dto.ts
│   │   │   │   ├── garment-filter.dto.ts
│   │   │   │   └── garment-response.dto.ts
│   │   │   └── __tests__/
│   │   │
│   │   ├── avatar/                    # 3D avatar management
│   │   │   ├── avatar.module.ts
│   │   │   ├── avatar.controller.ts
│   │   │   ├── avatar.service.ts
│   │   │   ├── processors/
│   │   │   │   └── avatar-generate.processor.ts
│   │   │   ├── dto/
│   │   │   │   ├── create-avatar.dto.ts
│   │   │   │   ├── avatar-response.dto.ts
│   │   │   │   └── avatar-status.dto.ts
│   │   │   └── __tests__/
│   │   │
│   │   ├── outfit/                    # Outfit generation & suggestions
│   │   │   ├── outfit.module.ts
│   │   │   ├── outfit.controller.ts
│   │   │   ├── outfit.service.ts
│   │   │   ├── strategies/            # Recommendation strategies
│   │   │   │   ├── daily.strategy.ts
│   │   │   │   ├── event-based.strategy.ts
│   │   │   │   └── weather-based.strategy.ts
│   │   │   ├── processors/
│   │   │   │   └── outfit-recommend.processor.ts
│   │   │   ├── dto/
│   │   │   │   ├── generate-outfit.dto.ts
│   │   │   │   ├── schedule-outfit.dto.ts
│   │   │   │   └── outfit-response.dto.ts
│   │   │   └── __tests__/
│   │   │
│   │   ├── calendar/                  # Event scheduling
│   │   │   ├── calendar.module.ts
│   │   │   ├── calendar.controller.ts
│   │   │   ├── calendar.service.ts
│   │   │   ├── integrations/
│   │   │   │   └── google-calendar.client.ts
│   │   │   ├── dto/
│   │   │   └── __tests__/
│   │   │
│   │   ├── vendor/                    # B2B vendor management (Stage 2)
│   │   │   ├── vendor.module.ts
│   │   │   ├── vendor.controller.ts
│   │   │   ├── vendor.service.ts
│   │   │   ├── dto/
│   │   │   │   ├── create-vendor.dto.ts
│   │   │   │   ├── catalog-item.dto.ts
│   │   │   │   └── vendor-response.dto.ts
│   │   │   └── __tests__/
│   │   │
│   │   ├── analytics/                 # B2B analytics (Stage 2)
│   │   │   ├── analytics.module.ts
│   │   │   ├── analytics.controller.ts
│   │   │   ├── analytics.service.ts
│   │   │   ├── dto/
│   │   │   └── __tests__/
│   │   │
│   │   ├── size/                      # Size mapping & recommendation
│   │   │   ├── size.module.ts
│   │   │   ├── size.controller.ts
│   │   │   ├── size.service.ts
│   │   │   ├── dto/
│   │   │   └── __tests__/
│   │   │
│   │   ├── notification/              # Push notifications & WebSocket
│   │   │   ├── notification.module.ts
│   │   │   ├── notification.gateway.ts  # WebSocket gateway
│   │   │   ├── notification.service.ts
│   │   │   └── __tests__/
│   │   │
│   │   └── admin/                     # System administration
│   │       ├── admin.module.ts
│   │       ├── admin.controller.ts
│   │       ├── admin.service.ts
│   │       ├── dto/
│   │       └── __tests__/
│   │
│   ├── common/                        # Cross-cutting concerns
│   │   ├── decorators/
│   │   │   ├── current-user.decorator.ts
│   │   │   ├── roles.decorator.ts
│   │   │   └── api-paginated.decorator.ts
│   │   ├── filters/
│   │   │   └── all-exceptions.filter.ts
│   │   ├── interceptors/
│   │   │   ├── transform.interceptor.ts   # Wraps responses in { success, data }
│   │   │   ├── logging.interceptor.ts
│   │   │   └── timeout.interceptor.ts
│   │   ├── pipes/
│   │   │   └── zod-validation.pipe.ts
│   │   ├── guards/
│   │   │   ├── jwt-auth.guard.ts
│   │   │   └── roles.guard.ts
│   │   └── constants/
│   │       ├── roles.constant.ts
│   │       ├── queues.constant.ts
│   │       └── error-codes.constant.ts
│   │
│   ├── config/                        # Configuration management
│   │   ├── app.config.ts
│   │   ├── database.config.ts
│   │   ├── redis.config.ts
│   │   ├── storage.config.ts
│   │   ├── jwt.config.ts
│   │   └── config.module.ts
│   │
│   ├── infrastructure/                # Infrastructure services
│   │   ├── database/
│   │   │   ├── prisma.service.ts
│   │   │   └── prisma.module.ts
│   │   ├── storage/
│   │   │   ├── storage.service.ts       # R2/S3 abstraction
│   │   │   └── storage.module.ts
│   │   ├── queue/
│   │   │   ├── queue.service.ts
│   │   │   └── queue.module.ts
│   │   └── cache/
│   │       ├── cache.service.ts
│   │       └── cache.module.ts
│   │
│   ├── app.module.ts                  # Root module
│   └── main.ts                        # Application entry point
│
├── test/                              # E2E tests
│   ├── app.e2e-spec.ts
│   ├── auth.e2e-spec.ts
│   ├── wardrobe.e2e-spec.ts
│   └── jest-e2e.json
│
├── .env                               # Local env (gitignored)
├── .env.example                       # Env template
├── nest-cli.json
├── tsconfig.json
├── tsconfig.build.json
├── vitest.config.ts
└── package.json
```

---

## 3. AI Repo — Python *(separate repo: `serendeva-ai` — worker + FIM)*

> **Reference only — this tree lives in the `serendeva-ai` repository, not here.** Shown so contributors understand the shape of the counterpart service. Do not scaffold any of this under `apps/` in the monorepo. `serendeva-ai` is a small Python monorepo holding **two deployables** — the CV/3D **worker** and the **FIM** recommendation model — plus shared code. The worker calls the FIM in-process (no network contract between them).

```
serendeva-ai/                          # ← separate repository & droplet(s)
├── services/
│   ├── worker/                        # FastAPI + BullMQ consumer (CV, 3D, body, size)
│   │   ├── app/
│   │   │   ├── main.py                # FastAPI entry point
│   │   │   ├── config.py              # Settings (pydantic BaseSettings)
│   │   │   ├── consumers/             # BullMQ/Redis job consumers
│   │   │   │   ├── garment_worker.py  # Garment processing pipeline
│   │   │   │   ├── avatar_worker.py   # Avatar generation pipeline
│   │   │   │   └── outfit_worker.py   # Recommendation job → calls fim in-process
│   │   │   ├── services/              # Business logic
│   │   │   │   ├── background_removal.py  # rembg integration
│   │   │   │   ├── garment_classifier.py  # CNN/ViT classification
│   │   │   │   ├── body_detector.py       # MediaPipe body landmarks
│   │   │   │   ├── mesh_generator.py       # 3D mesh generation
│   │   │   │   └── size_estimator.py       # Size calculation
│   │   │   ├── models/                # CV model loading & inference
│   │   │   │   ├── fashion_clip.py
│   │   │   │   └── body_pose.py
│   │   │   └── api/                   # HTTP endpoints (health, manual triggers)
│   │   │       ├── health.py
│   │   │       └── jobs.py
│   │   └── tests/
│   │
│   └── fim/                           # Fashion Intelligence Model (the sellable product)
│       ├── app/
│       │   ├── serve.py               # Inference entrypoint (in-process import + optional HTTP)
│       │   ├── recommender.py         # Hybrid ranking model (CF + content + context)
│       │   └── features/              # Feature extraction (visual, contextual)
│       ├── training/                  # Training pipelines, experiments, notebooks
│       └── tests/
│
├── shared/                            # Shared Python across services
│   ├── contracts/                     # Pydantic models GENERATED from platform JSON Schema (pinned version)
│   ├── storage.py                     # R2 upload/download
│   ├── redis_client.py                # Upstash Redis / BullMQ connection
│   └── config.py
│
├── ml_models/                         # Pre-trained model weights (gitignored)
│   └── .gitkeep
├── Dockerfile.worker                  # → Droplet B
├── Dockerfile.fim                     # → own box/GPU only when justified
├── pyproject.toml                     # uv workspace (both services)
└── .env.example
```

---

## 4. `apps/web/` — Next.js (marketing site + vendor portal)

> **Audience (2026-11-14):** the landing page is marketing and branding; `(auth)` and `(dashboard)` are the vendor portal, for vendors only. General users use the mobile app and have no web features.

```
apps/web/
├── src/
│   ├── app/                           # App Router
│   │   ├── layout.tsx                 # Root layout
│   │   ├── page.tsx                   # Landing page
│   │   ├── globals.css
│   │   │
│   │   ├── (auth)/                    # Auth group
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   │
│   │   ├── (dashboard)/               # Protected dashboard group
│   │   │   ├── layout.tsx             # Dashboard layout with sidebar
│   │   │   ├── page.tsx               # Dashboard overview
│   │   │   ├── catalog/
│   │   │   │   ├── page.tsx           # The vendor's catalog: table, pagination, row menu (BL-142)
│   │   │   │   ├── new/page.tsx       # Add an item with its photo
│   │   │   │   └── [id]/page.tsx      # Edit or delete an item
│   │   │   ├── analytics/
│   │   │   │   └── page.tsx           # One month of k = 20 aggregates: totals, categories, sizes (BL-143)
│   │   │   ├── settings/
│   │   │   │   └── page.tsx           # Vendor settings
│   │   │   └── api-keys/
│   │   │       └── page.tsx           # API key management
│   │   │
│   │   └── api/                       # API routes (if needed)
│   │
│   ├── components/                    # React components
│   │   ├── ui/                        # Base UI components
│   │   │   ├── button.tsx
│   │   │   ├── input.tsx
│   │   │   ├── modal.tsx
│   │   │   └── table.tsx
│   │   ├── layout/
│   │   │   ├── sidebar.tsx
│   │   │   ├── header.tsx
│   │   │   └── site-footer.tsx        # The one footer: landing, portal, legal pages
│   │   ├── catalog/
│   │   │   ├── product-table.tsx
│   │   │   └── product-form.tsx
│   │   └── dashboard/
│   │       └── analytics-*.tsx        # /analytics: panel, month nav, totals, categories, sizes
│   │
│   ├── content/                       # Copy modules: every interface string (DESIGN_SYSTEM §8)
│   │   ├── analytics.ts               # The analytics page
│   │   ├── catalog.ts                 # Catalog pages: labels, messages, field limits
│   │   ├── legal.ts                   # /privacy and /terms
│   │   ├── kit.ts                     # Words the kit shows itself (pagination, withheld numbers)
│   │   └── site.ts                    # Footer words
│   │
│   ├── hooks/                         # Custom React hooks
│   │   ├── use-auth.ts
│   │   └── use-vendor.ts
│   │
│   ├── lib/                           # Utilities
│   │   ├── analytics-period.ts        # The analytics month: ?period, steps, labels (UTC)
│   │   ├── api.ts                     # Fetch wrapper
│   │   └── auth.ts                    # Auth helpers
│   │
│   └── styles/                        # CSS modules
│       ├── dashboard.module.css
│       ├── catalog.module.css
│       └── analytics.module.css
│
├── public/                            # Static assets
├── .env.local
├── .env.example
├── next.config.ts
├── tsconfig.json
└── package.json
```

---

## 5. `apps/mobile/` — Expo (prebuild) + React Navigation

Foundation: **Expo SDK 57, prebuild workflow, New Architecture**; navigation is **React Navigation**; native capabilities are **Expo Modules API** local modules. Detailed rationale and the feature-slicing / Clean-Architecture rules live in `AGENTS/MOBILE_ARCHITECTURE.md` (authoritative for the mobile app) — this is the directory summary.

```
apps/mobile/
├── ios/                               # GENERATED by `expo prebuild` (gitignored, build output)
├── android/                           # GENERATED by `expo prebuild` (gitignored, build output)
│
├── modules/                           # Expo Modules API — local native modules
│   ├── body-scan/                     #   ios/*.swift (ARKit) · android/*.kt (ARCore) · src/
│   ├── glass/ · camera/ · haptics/ · payments/
│
├── src/
│   ├── features/                      # Feature-sliced
│   │   ├── auth/ profile/ calendar/ wardrobe/        # Simple: screens/components/hooks/api/store
│   │   └── outfits/ try-on/ body-scan/               # Complex: presentation/domain/data (Clean Arch)
│   ├── design-system/                 # tokens/ + components/ (Atelier tokens from AGENTS/DESIGN_SYSTEM.md; Tamagui not adopted)
│   ├── core/
│   │   ├── navigation/                # React Navigation: RootNavigator/AuthNavigator/TabNavigator
│   │   ├── infrastructure/            # cache, analytics, storage, security, performance, env, permissions
│   │   ├── capabilities/              # payments, images, animation, notifications, deeplink, feature-flags
│   │   └── api/                       # wrapper around @serendeva/api-client
│   ├── native/                        # JS-side bridges (ports): *Bridge.ts → modules/*
│   └── App.tsx
│
├── __tests__/                         # jest (jest-expo preset): unit / integration / e2e
├── assets/
├── index.ts                           # registerRootComponent(App) from 'expo'
├── app.config.ts                      # Expo dynamic config (env-driven, plugins) — replaces app.json
├── eas.json                           # EAS Build profiles (dev/preview/production)
├── babel.config.js                    # babel-preset-expo
├── metro.config.js                    # expo/metro-config (monorepo watchFolders)
├── tsconfig.json                      # extends expo/tsconfig.base
└── package.json
```

> No `app/` (Expo Router) directory — navigation is imperative React Navigation under `src/core/navigation/`. No hand-authored `ios/`/`android/` sources, no `.xcconfig`/Podfile/`react-native.config.js` — prebuild + `app.config.ts` generate and configure the native projects.

---

## 6. `packages/` — Shared Libraries

### `packages/database/`
```
packages/database/
├── prisma/
│   ├── schema.prisma                  # Database schema
│   ├── migrations/                    # Migration history
│   └── seed.ts                        # Seed data
├── src/
│   ├── index.ts                       # Export PrismaClient
│   └── client.ts                      # Client instantiation
├── tsconfig.json
└── package.json                       # @serendeva/database
```

### `packages/types/`

> **Also the cross-repo contract source of truth.** The BullMQ job-payload / callback Zod schemas here are compiled to JSON Schema in CI and consumed by `serendeva-ai` (generated into Pydantic). See [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md) §6.

```
packages/types/
├── src/
│   ├── index.ts                       # Barrel export
│   ├── user.ts                        # User types + Zod schemas
│   ├── contracts.ts                   # Job payload / callback schemas (cross-repo contract)
│   ├── garment.ts                     # Garment types + Zod schemas
│   ├── outfit.ts                      # Outfit types + Zod schemas
│   ├── avatar.ts                      # Avatar types + Zod schemas
│   ├── vendor.ts                      # Vendor types + Zod schemas
│   ├── calendar.ts                    # Calendar types + Zod schemas
│   ├── analytics.ts                   # Analytics types
│   ├── api.ts                         # API response/error types
│   └── enums.ts                       # Shared const objects (role, status, etc.)
├── tsconfig.json
└── package.json                       # @serendeva/types
```

### `packages/api-client/`
```
packages/api-client/
├── src/
│   ├── index.ts
│   ├── client.ts                      # Base API client (fetch wrapper)
│   ├── hooks/
│   │   ├── use-auth.ts               # Auth mutations
│   │   ├── use-wardrobe.ts           # Wardrobe queries/mutations
│   │   ├── use-outfits.ts            # Outfit queries
│   │   ├── use-avatar.ts            # Avatar queries/mutations
│   │   └── use-vendor.ts            # Vendor queries (B2B)
│   └── keys.ts                       # Query key factory
├── tsconfig.json
└── package.json                       # @serendeva/api-client
```

### `packages/config/`
```
packages/config/
├── eslint/
│   ├── base.js                        # Base ESLint config
│   ├── nestjs.js                      # NestJS-specific rules
│   ├── react.js                       # React/RN-specific rules
│   └── next.js                        # Next.js-specific rules
├── typescript/
│   ├── base.json                      # Base tsconfig
│   ├── nestjs.json                    # NestJS tsconfig
│   ├── react.json                     # React tsconfig
│   └── next.json                      # Next.js tsconfig
├── prettier/
│   └── index.js                       # Prettier config
└── package.json                       # @serendeva/config
```

---

## 7. Key Configuration Files

### `turbo.json`
```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalDependencies": ["**/.env.*local"],
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    },
    "lint": {},
    "test": {
      "dependsOn": ["^build"]
    },
    "db:generate": {
      "cache": false
    },
    "db:migrate": {
      "cache": false
    }
  }
}
```

### `pnpm-workspace.yaml`
```yaml
packages:
  - "apps/*"
  - "packages/*"
```

### Root `package.json`
```json
{
  "name": "serendeva-platform",
  "private": true,
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "format": "prettier --write .",
    "db:generate": "turbo run db:generate --filter=@serendeva/database",
    "db:migrate": "turbo run db:migrate --filter=@serendeva/database",
    "db:seed": "turbo run db:seed --filter=@serendeva/database"
  },
  "devDependencies": {
    "turbo": "^2.x",
    "prettier": "^3.x"
  },
  "packageManager": "pnpm@9.x"
}
```
