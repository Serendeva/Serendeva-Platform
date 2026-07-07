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
| **Database** | **Neon PostgreSQL** | Serverless Postgres, scales to zero, branch-per-PR, ACID-compliant, $0 free tier. |
| **Cache/Queue** | **Upstash Redis** | Serverless Redis, pay-per-request, BullMQ-compatible, global replication. |
| **Job Queue** | **BullMQ** | Mature, Redis-backed, supports priority queues, retries, dead letter queues. |
| **Validation** | **Zod** (shared) + **class-validator** (NestJS) | Zod schemas shared across frontend/backend; class-validator for NestJS pipe integration. |
| **Auth** | **JWT** (access + refresh) | Stateless, scalable, industry standard. Refresh token rotation for security. |
| **API Docs** | **Swagger** via `@nestjs/swagger` | Auto-generated OpenAPI spec from decorators. |

### 2.2 AI Worker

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
| **Framework** | **React Native** (TypeScript) | Cross-platform, large ecosystem, team expertise. |
| **Dev Tooling** | **Expo SDK 53** | First-class monorepo support, OTA updates, simplified native module management. |
| **Navigation** | **Expo Router** | File-based routing (like Next.js), built on React Navigation. |
| **State (Server)** | **TanStack Query v5** | Declarative server state, caching, background refetch, optimistic updates. |
| **State (Client)** | **Zustand** | Lightweight, no boilerplate, perfect for UI state (modals, toggles). |
| **Styling** | **Tamagui** | Universal styling (works on web + native), theming, optimizing compiler. |
| **3D Rendering** | **Three.js** via `react-three-fiber` + native JSI modules | React-friendly 3D, fallback to native for AR performance. |
| **AR Module** | **Native Kotlin/Swift** via JSI | ARCore (Android) + ARKit (iOS), bypasses JS bridge for 60 FPS. |
| **Storage** | **MMKV** | 30x faster than AsyncStorage for key-value persistence. |
| **Forms** | **React Hook Form** + **Zod** | Performant form handling with shared validation schemas. |

### 3.2 B2B Web Portal

| Component | Choice | Justification |
|---|---|---|
| **Framework** | **Next.js 15** (App Router) | SSR for SEO, RSC for performance, file-based routing. |
| **Styling** | **Vanilla CSS** + **CSS Modules** | Maximum control, no build-time CSS-in-JS overhead. |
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
| `@serendeva/ui` | Shared UI components (if using Tamagui across web + mobile) |

---

## 5. External APIs & Services

### 5.1 Required (Stage 1)

| Service | Provider | Cost | Purpose |
|---|---|---|---|
| **Database** | Neon PostgreSQL | Free → $19/mo | Primary database |
| **Redis** | Upstash | Free → $10/mo | Cache + BullMQ queues |
| **Object Storage** | Cloudflare R2 | ~$0.015/GB | 2D/3D asset storage (zero egress) |
| **Auth (Optional)** | In-house JWT | $0 | Custom JWT auth (no external provider needed) |
| **Weather** | OpenWeatherMap | Free (1000 req/day) | Weather data for outfit context |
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

## 7. Cost Projection (Monthly)

### Stage 1 (MVP — Development Phase)

| Item | Cost |
|---|---|
| DigitalOcean Droplet (2GB RAM) | ~$12/mo |
| Neon PostgreSQL (Free) | $0 |
| Upstash Redis (Free) | $0 |
| Cloudflare R2 (~10GB) | ~$0.15 |
| Domain + SSL (Cloudflare) | ~$10/yr |
| **Total** | **~$13/mo** |

### Stage 1 (Production — Early Users)

| Item | Cost |
|---|---|
| DigitalOcean Droplet (4GB RAM) | ~$24/mo |
| Neon PostgreSQL (Pro) | ~$19/mo |
| Upstash Redis (Pro) | ~$10/mo |
| Cloudflare R2 (~100GB) | ~$1.50/mo |
| Sentry (Free tier) | $0 |
| **Total** | **~$55/mo** |

### Stage 2 (B2B — Growth)

| Item | Cost |
|---|---|
| DigitalOcean Droplet (8GB + GPU optional) | ~$48–96/mo |
| Neon PostgreSQL (Scale) | ~$69/mo |
| Upstash Redis (Pro+) | ~$30/mo |
| Cloudflare R2 (~1TB) | ~$15/mo |
| External APIs | ~$50–200/mo |
| **Total** | **~$212–410/mo** |
