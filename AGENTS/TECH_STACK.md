# Séréndeva — Tech Stack

> Evaluated, justified technology choices for the entire platform.

---

## 1. Monorepo Structure

| Tool | Choice | Justification |
|---|---|---|
| **Monorepo Manager** | **Turborepo** | Incremental builds, smart caching, parallel task execution. Simpler than Nx for our team size. |
| **Package Manager** | **pnpm** | Strict dependency isolation, fastest install times, excellent monorepo workspace support. |
| **Workspace Scope** | `@serendeva/*` | All shared packages prefixed with `@serendeva/` to avoid naming collisions. |

---

## 2. Backend Stack

### 2.1 Core API

| Component | Choice | Justification |
|---|---|---|
| **Framework** | **NestJS** (TypeScript) | Modular architecture, built-in DI, guards, interceptors, pipes. Enterprise-grade for our domain complexity. |
| **Runtime** | **Node.js 22 LTS** | Latest LTS with native ESM, improved performance. |
| **ORM** | **Prisma 7** | Schema-first, excellent DX, auto-generated types, Prisma Studio for debugging. Pure TS engine in v7 closes perf gap with Drizzle. |
| **Database** | **Self-hosted PostgreSQL 17** | Runs in Docker — local Postgres for dev, a container on Droplet A for prod. ACID-compliant, full SQL, no managed-provider cold starts. **Neon is dropped for now** — its free-tier cold starts made the dev loop sluggish; revisit a managed Postgres (e.g. DO Managed DB) if the ops burden outgrows the savings. |
| **Cache/Queue** | **Upstash Redis** | Serverless Redis, pay-per-request, BullMQ-compatible, global replication. |
| **Job Queue** | **BullMQ** | Mature, Redis-backed, supports priority queues, retries, dead letter queues. |
| **Validation** | **Zod** (shared) + **`nestjs-zod`** DTOs | Zod schemas in `@serendeva/types` are the single source; DTO classes are derived via `createZodDto` so validation rules are never duplicated (see `CODE_STANDARDS.md` §2.2). |
| **Image sanitization** | **`sharp`** + **`file-type`** | Magic-byte sniffing + re-encode on every upload — strips EXIF/GPS, neutralizes malformed-image exploits (`DATA_LIFECYCLE.md` §2). |
| **Logging** | **pino** via `nestjs-pino` | Structured JSON logs with redaction list + request ids (`OPERATIONS_AND_RELIABILITY.md` §3). |
| **Auth** | **JWT** (access + refresh) | Stateless, scalable, industry standard. Refresh token rotation for security. |
| **API Docs** | **Swagger** via `@nestjs/swagger` | Auto-generated OpenAPI spec from decorators. |

### 2.2 AI Worker *(separate repo: `serendeva-ai`, separate droplet)*

> The AI worker is **not** part of this monorepo. It lives in the `serendeva-ai` repository (which also houses the **FIM** recommendation model) and deploys to its own DigitalOcean droplet. The stack below is documented here for platform-wide context; the authoritative version lives in that repo's README. See [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md).

| Component | Choice | Justification |
|---|---|---|
| **Framework** | **Python FastAPI** | Async, high-performance, native support for ML libraries. |
| **ML Runtime** | **PyTorch** / **ONNX Runtime** | Industry standard for computer vision and 3D generation. |
| **Body Detection** | **MediaPipe** (Google) | Free, real-time body landmark detection (33 points), runs on CPU. |
| **Background Removal** | **rembg** (U²-Net) | Open-source, high-quality background removal. |
| **3D Generation** | Custom pipeline + **Trimesh** / **Open3D** | For mesh generation, manipulation, and GLB export. |
| **Image Classification** | **FashionCLIP** / **ResNet-50** (fine-tuned) | Pre-trained on fashion datasets, fine-tuned on our categories. |

### 2.3 Why Prisma Over Drizzle?

We evaluated both extensively:

| Factor | Prisma 7 | Drizzle |
|---|---|---|
| Schema Management | Schema-first (single source of truth) | Code-first (schema in TS files) |
| DX | Superior — Prisma Studio, auto-completion | Good, but requires more SQL knowledge |
| Migration | `prisma migrate` — battle-tested | `drizzle-kit` — newer, less mature |
| NestJS Integration | First-class, well-documented | Community-supported, works but less docs |
| Team Accessibility | Better for mixed-experience teams | Better for SQL-heavy developers |
| Performance (v7) | Competitive — pure TS engine | ~10-15% faster in raw benchmarks |

**Decision:** Prisma wins for our team because of DX, schema-first clarity, and ecosystem maturity. The v7 performance improvements make the gap negligible.

---

## 3. Frontend Stack

### 3.1 Mobile App

| Component | Choice | Justification |
|---|---|---|
| **Framework** | **React Native** (TypeScript), **New Architecture** (Fabric + TurboModules/JSI) on | Cross-platform, large ecosystem, team expertise. New Arch is the actual 60 FPS lever. |
| **Dev Tooling** | **Expo SDK 57 — prebuild workflow** (Continuous Native Generation) | Real `ios/`/`android/` generated from `app.config.ts` + config plugins, regenerable on upgrade. Keeps EAS Build, OTA (`expo-updates`), first-class pnpm-monorepo support. **Not** Expo Go — full custom native access. SDK 57 pins RN 0.86 / React 19.2. |
| **Native Modules** | **Expo Modules API** (Swift/Kotlin, New Arch) | Idiomatic prebuild path for ARKit/ARCore/camera/haptics/payments. No legacy async bridge. |
| **Navigation** | **React Navigation** (native-stack + bottom-tabs) | Imperative navigators (`RootNavigator`/`AuthNavigator`/`TabNavigator`), pairs with the `src/features` feature-sliced structure. |
| **State (Server)** | **TanStack Query v5** | Declarative server state, caching, background refetch, optimistic updates. |
| **State (Client)** | **Zustand** | Lightweight, no boilerplate, perfect for UI state (modals, toggles). |
| **Styling** | **RN `StyleSheet` + design tokens from `@serendeva/ui`** | Tamagui was evaluated and not adopted (never installed; compiler migration risk on RN 0.86). Tokens are the single source shared with web. See `DESIGN_SYSTEM.md`. |
| **3D Rendering** | **Three.js** via `react-three-fiber` + native JSI modules | React-friendly 3D, fallback to native for AR performance. |
| **AR Module** | **Native Kotlin/Swift** via JSI | ARCore (Android) + ARKit (iOS), bypasses JS bridge for 60 FPS. |
| **Storage** | **MMKV** | 30x faster than AsyncStorage for key-value persistence. |
| **Forms** | **React Hook Form** + **Zod** | Performant form handling with shared validation schemas. |

### 3.2 Web (marketing site and vendor portal)

| Component | Choice | Justification |
|---|---|---|
| **Framework** | **Next.js 15** (App Router) | SSR for SEO, RSC for performance, file-based routing. |
| **Styling** | **Vanilla CSS** + **CSS Modules** + CSS variables from `@serendeva/ui` tokens | Maximum control, no CSS-in-JS overhead. Radix UI primitives (unstyled) for accessible complex widgets. See `DESIGN_SYSTEM.md`. |
| **State** | **TanStack Query v5** | Same patterns as mobile, shared hooks from `@serendeva/api-client`. |
| **Charts** | **Recharts** | Simple, composable React charts for analytics dashboards. |
| **Tables** | **TanStack Table** | Headless, powerful table logic for vendor data management. |
| **Forms** | **React Hook Form** + **Zod** | Consistent with mobile. |

### 3.3 Why TanStack?

**TanStack Query** is the industry standard for server state management in React:

- **Eliminates Redux for API data** — no more manual loading/error/data states
- **Automatic caching** — deduplicates requests, background refetching
- **Optimistic updates** — instant UI feedback on mutations
- **Offline support** — with `persistQueryClient` + MMKV adapter
- **Shared across mobile + web** — same hooks, same patterns

**TanStack Table** for the B2B portal:

- **Headless** — complete control over UI
- **Sorting, filtering, pagination** — built-in, no custom logic needed
- Perfect for vendor product catalog management

---

## 4. Shared Packages (`packages/`)

| Package | Contents |
|---|---|
| `@serendeva/types` | Shared TypeScript interfaces, Zod schemas, DTOs |
| `@serendeva/utils` | Common helpers (date formatting, color utilities, size conversions) |
| `@serendeva/config` | Shared ESLint, Prettier, TypeScript base configs |
| `@serendeva/database` | Prisma schema, client, seed scripts |
| `@serendeva/api-client` | TanStack Query hooks, API endpoints, fetch utilities |
| `@serendeva/ui` | Design tokens (colour, type, spacing, motion) as TS + generated CSS variables; components stay per-platform |

---

## 5. External APIs & Services

### 5.1 Required (Stage 1)

| Service | Provider | Cost | Purpose |
|---|---|---|---|
| **Database** | Self-hosted PostgreSQL (Docker) | $0 (runs on Droplet A) | Primary database |
| **Redis** | Upstash | Free → $10/mo | Cache + BullMQ queues |
| **Object Storage** | Cloudflare R2 | ~$0.015/GB | 2D/3D asset storage (zero egress) |
| **Auth (Optional)** | In-house JWT | $0 | Custom JWT auth (no external provider needed) |
| **Weather** | MET Norway Locationforecast | Free (no key; identifying `User-Agent`, credit "Data from MET Norway") | Weather data for outfit context, fetched by the API (owner decision 2026-12-05, BL-124; replaces OpenWeatherMap) |
| **Background Removal** | rembg (self-hosted) | $0 | Open-source, runs in FastAPI worker |

### 5.2 Required (Stage 2)

| Service | Provider | Cost | Purpose |
|---|---|---|---|
| **Google Calendar** | Google Calendar API / MCP | Free (quota-based) | Event scheduling, outfit planning |
| **Body Measurement** | MediaPipe (self-hosted) | $0 | Body landmark detection from photos |
| **Size Recommendation** | Bold Metrics API | $$ (enterprise pricing) | Cross-vendor size mapping (evaluate vs. building in-house) |
| **Email** | Resend | Free → $20/mo | Transactional emails (verification, notifications) |
| **Monitoring** | Sentry | Free (5K errors/mo) | Error tracking + performance monitoring |

### 5.3 Consider (Stage 2+)

| Service | Provider | Purpose |
|---|---|---|
| **Virtual Try-On** | Kling VTO API | Photorealistic garment try-on (supplement our 3D approach) |
| **3D Garment Engine** | Style3D API | Professional cloth physics simulation |
| **Push Notifications** | Expo Notifications | Free push via Expo |
| **Analytics** | PostHog (self-hosted) | Product analytics without data leaving your infra |

---

## 6. DevOps & Tooling

| Tool | Purpose |
|---|---|
| **Docker** + **docker-compose** | Local development + production deployment |
| **GitHub Actions** | CI/CD pipeline (lint → test → build → deploy) |
| **Husky** + **lint-staged** | Pre-commit hooks (lint, format, type-check) |
| **Commitlint** | Enforce conventional commits |
| **ESLint** (flat config) | Linting with `@typescript-eslint` |
| **Prettier** | Code formatting |
| **Vitest** | Unit + integration testing (faster than Jest) |
| **Playwright** | E2E testing for web portal |
| **Sentry** | Error tracking + performance monitoring |

---

## 7. Infrastructure & Cost Projection (Monthly)

> Two independent droplets: **Droplet A** (App — this repo) and **Droplet B** (AI — `serendeva-ai` repo, worker + FIM). Guiding constraint: **keep cost minimal; MVP does not use a GPU.**

### 7.1 Stage 1 (MVP — Development Phase)

| Item | Spec | Cost |
|---|---|---|
| Droplet A — App | Basic 2 vCPU / 4GB (NestJS + Next.js + Nginx) | ~$24/mo |
| Droplet B — AI Worker | Basic 2 vCPU / 4GB, **CPU-only** | ~$24/mo |
| PostgreSQL (self-hosted, Docker on Droplet A) | included in droplet | $0 |
| Upstash Redis | Free | $0 |
| Cloudflare R2 (~10GB) | zero egress | ~$0.15 |
| Domain + SSL (Cloudflare) | — | ~$10/yr |
| **Total** | | **~$48/mo** |

> Cheapest possible start: co-locate everything on **one** $24 droplet and split the worker out to Droplet B the moment CV/3D jobs start starving the API (recommended before any real users). The repos stay separate regardless of how many droplets you run.

### 7.2 Stage 1 (Production — Early Users)

| Item | Spec | Cost |
|---|---|---|
| Droplet A — App | General Purpose 2 vCPU / 8GB | ~$63/mo |
| Droplet B — AI Worker | **CPU-Optimized 4 vCPU / 8GB** (dedicated cores for inference) | ~$84/mo |
| PostgreSQL (self-hosted, Docker on Droplet A) | included in droplet | $0 |
| Upstash Redis | Pay-as-you-go | ~$10/mo |
| Cloudflare R2 (~100GB) | — | ~$1.50/mo |
| Sentry | Free tier | $0 |
| **Total** | | **~$159/mo** |

> Co-locating Postgres on Droplet A is fine at MVP scale, but it competes with the API/Nginx for RAM and I/O. When DB load starts contending with request latency (watch p95 + disk I/O), move Postgres to its own volume/droplet or a **managed Postgres** — this is the "revisit Neon/DO Managed DB" point, budgeted at Stage 2 (§7.4).

### 7.3 Droplet Recommendation for the AI Worker (Droplet B)

**MVP → early production: use a CPU droplet, not a GPU droplet.**

| Phase | Recommended droplet | Why |
|---|---|---|
| **MVP** | Basic **2 vCPU / 4GB** (~$24/mo) | rembg, MediaPipe, and classification run acceptably on CPU at low volume. Prioritize dependency/pipeline correctness over speed. |
| **Early production** | **CPU-Optimized 4 vCPU / 8GB** (~$84/mo) | Dedicated (non-shared) 2.6GHz+ cores give consistent inference latency; 2:1 RAM:CPU suits image pipelines. This is the sweet spot for Stage 1. |
| **Scale-up (still CPU)** | CPU-Optimized 8 vCPU / 16GB (~$168/mo) | Vertical bump before adding GPU; run multiple worker processes across cores. |

**When (and only when) to add a GPU — Stage 2, on-demand:**

- Trigger: real-time/neural **3D garment & avatar generation** or high-volume ViT inference makes CPU latency unacceptable.
- **Do NOT run a 24/7 GPU droplet.** Instead:
  1. **Preferred — burst/serverless GPU:** offload only the GPU-heavy job to a per-second serverless GPU (e.g., Runpod, Modal, Replicate, or a DO GPU droplet spun up on demand and destroyed after the batch). You pay only for seconds of actual inference.
  2. DO GPU droplets start around **~$0.76/GPU/hr** (NVIDIA RTX 4000 Ada, 20GB VRAM tier) — fine for occasional batch 3D generation if you power it down between runs.
- Keep the always-on worker CPU-only; treat GPU as an ephemeral compute pool the worker dispatches to.

### 7.4 Stage 2 (B2B — Growth)

| Item | Spec | Cost |
|---|---|---|
| Droplet A — App | General Purpose 4 vCPU / 16GB | ~$126/mo |
| Droplet B — AI Worker | CPU-Optimized 8 vCPU / 16GB | ~$168/mo |
| GPU (on-demand burst) | ~$0.76/GPU/hr, powered down between jobs | ~$30–120/mo (usage-based) |
| PostgreSQL — dedicated (DO Managed DB or DB droplet) + read replica | 2–4 vCPU / 8GB | ~$60/mo |
| Upstash Redis | Pro | ~$30/mo |
| Cloudflare R2 (~1TB) | — | ~$15/mo |
| External APIs (FIM infra, size, email) | — | ~$50–200/mo |
| **Total** | | **~$479–719/mo** (scales with usage) |

> At Stage 2, co-locating Postgres on the app droplet no longer holds — HA + read replicas justify moving off it. This is where a **managed Postgres** (revisiting the Neon decision, or DO Managed DB) becomes the pragmatic choice.
