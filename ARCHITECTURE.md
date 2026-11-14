# Séréndeva Platform — Code Architecture

> **Rating: 8/10** — Well-structured monorepo with clean layering (controller → service → repository), proper separation of concerns, and strong conventions. The scaffolding is thorough and the cross-repo contract is well-thought-out. The main gaps are: (1) all modules beyond `health` are empty stubs awaiting Phase 1, (2) no real business logic yet, (3) no integration/E2E test infrastructure beyond a single unit test file, and (4) the `@serendeva/ui` package is a placeholder.

---

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                  │
│  ┌─────────────────┐  ┌──────────────────┐  ┌───────────────────┐  │
│  │ Mobile App      │  │  B2B Web Portal  │  │ Native AR Module  │  │
│  │ React Native    │  │  Next.js 15      │  │ Kotlin / Swift    │  │
│  │ (Expo SDK 53)   │  │  App Router      │  │ (JSI)             │  │
│  └────────┬────────┘  └────────┬─────────┘  └────────┬──────────┘  │
└───────────┼─────────────────────┼──────────────────────┼────────────┘
            │                     │                      │
            ▼                     ▼                      ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     API GATEWAY — NestJS                             │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────┐     │
│  │                   Middleware Pipeline                        │    │
│  │  Helmet → CORS → ValidationPipe → Rate Limit → JWT → RBAC  │    │
│  └────────────────────────────────────────────────────────────┘     │
│                                                                      │
│  ┌──────┐ ┌────────┐ ┌───────┐ ┌──────────┐ ┌─────┐ ┌──────────┐ │
│  │ Auth │ │ User   │ │Wardrobe│ │ Outfit   │ │ Cal │ │ Avatar   │ │
│  │ (stub)│ │ (stub) │ │ (stub) │ │ (stub)  │ │(stub)│ │ (stub)   │ │
│  └──────┘ └────────┘ └───────┘ └──────────┘ └─────┘ └──────────┘ │
│  ┌──────┐ ┌────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────────┐│
│  │ Vend │ │Analyt  │ │ Size    │ │Notif    │ │ Admin           ││
│  │(stub)│ │(stub)  │ │ (stub)  │ │ (stub)  │ │ (stub)          ││
│  └──────┘ └────────┘ └─────────┘ └─────────┘ └─────────────────┘│
│                                                                      │
└──────────────┬────────────────────────┬─────────────────────────────┘
               │                        │
               ▼                        ▼
┌────────────────────────┐   ┌──────────────────────────────────────┐
│     DATA LAYER         │   │    ASYNC PROCESSING LAYER             │
│                        │   │                                       │
│  ┌──────────────────┐  │   │  ┌────────────┐  ┌────────────────┐  │
│  │  PostgreSQL 17   │  │   │  │ Redis 7    │  │ BullMQ Queues  │  │
│  │  (self-hosted)   │  │   │  │ (ioredis)  │  │                │  │
│  │  via Prisma 7    │  │   │  └────────────┘  └───────┬────────┘  │
│  └──────────────────┘  │   │                          │            │
│  ┌──────────────────┐  │   │                          ▼            │
│  │ Cloudflare R2    │  │   │  ┌──────────────────────────────┐    │
│  │ (S3-compat)      │  │   │  │ AI Worker (serendeva-ai)     │    │
│  └──────────────────┘  │   │  │ Python FastAPI — CPU-only MVP │    │
│                        │   │  │ • BG removal / Classification│    │
└────────────────────────┘   │  │ • 3D Mesh / Landmarks / Size │    │
                             │  │ • Outfit Recommendation       │    │
                             │  └──────────────────────────────┘    │
                             └──────────────────────────────────────┘
```

**Pattern:** Modular Monolith + one detached AI worker. Two repos (`serendeva-platform` TS, `serendeva-ai` Python) communicating via BullMQ + R2 + versioned Zod contracts.

---

## 2. Monorepo Package Map

| Package | Path | Purpose |
|---|---|---|
| `@serendeva/config` | `packages/config/` | ESLint flat configs (base/nest/react/next), Prettier, tsconfig bases |
| `@serendeva/types` | `packages/types/` | **Single source of truth** for all shared types: Zod schemas, enums, API envelope, cross-repo contracts |
| `@serendeva/database` | `packages/database/` | Prisma 7 schema (23 tables), client with driver adapter, seed script |
| `@serendeva/utils` | `packages/utils/` | Pure utility functions (`isDefined`, `sleep`, `formatMoney`, `assertNever`) |
| `@serendeva/api-client` | `packages/api-client/` | Thin fetch wrapper + TanStack Query key factory |
| `@serendeva/ui` | `packages/ui/` | **Placeholder** — Tamagui deferred until designs finalized |

**Rule:** `apps/*` never import from each other. All sharing goes through `@serendeva/*` packages.

---

## 3. The `apps/api` — NestJS Backend (the core)

### 3.1 Boot Sequence (`main.ts`)

```
bootstrap()
  ├── NestFactory.create(AppModule, { bufferLogs: true })
  ├── app.use(helmet())
  ├── app.enableCors({ origins: [web, mobile], credentials: true })
  ├── app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] })
  ├── app.useGlobalPipes(ValidationPipe{ whitelist, forbidNonWhitelisted, transform })
  ├── SwaggerModule.setup('docs', ...)
  ├── app.listen(3001)
  └── Logger.log('API listening on :3001 (docs: /docs)')
```

### 3.2 Module Tree (`app.module.ts`)

```
AppModule
  ├── Global Modules
  │   ├── ConfigModule (app, database, redis, storage, jwt)
  │   ├── LoggerModule (nestjs-pino, redacts secrets)
  │   ├── ThrottlerModule (100 req/60s default)
  │   ├── PrismaModule (@Global)
  │   ├── CacheModule  (@Global)
  │   ├── QueueModule  (@Global)
  │   └── StorageModule (@Global)
  │
  ├── Feature Modules (all registered, all stubs except health)
  │   ├── HealthModule     ← THE ONLY LIVE MODULE
  │   ├── AuthModule       ← empty, Phase 1
  │   ├── UserModule       ← empty, Phase 1
  │   ├── WardrobeModule   ← empty, Phase 1
  │   ├── AvatarModule     ← empty, Phase 1
  │   ├── OutfitModule     ← empty, Phase 1
  │   ├── CalendarModule   ← empty, Phase 1
  │   ├── VendorModule     ← empty, Phase 2
  │   ├── AnalyticsModule  ← empty, Phase 2
  │   ├── SizeModule       ← empty, Phase 1/2
  │   ├── NotificationModule ← empty, Phase 1
  │   └── AdminModule      ← empty, Phase 2
  │
  └── Global Providers
      ├── APP_FILTER     → AllExceptionsFilter
      ├── APP_INTERCEPTOR → TransformInterceptor
      └── APP_GUARD      → ThrottlerGuard
```

### 3.3 Config Module

| Config | File | Keys |
|---|---|---|
| `app` | `config/app.config.ts` | `env`, `port`, `webOrigin`, `mobileOrigin`, `internalServiceSecret` |
| `database` | `config/database.config.ts` | `url` |
| `redis` | `config/redis.config.ts` | `url` |
| `storage` | `config/storage.config.ts` | `endpoint`, `accessKeyId`, `secretAccessKey`, `bucket` |
| `jwt` | `config/jwt.config.ts` | `accessSecret`, `refreshSecret`, `accessTtl` (15m), `refreshTtl` (7d) |

### 3.4 Infrastructure Layer (all `@Global`)

| Service | File | What it does |
|---|---|---|
| `PrismaService` | `infrastructure/database/prisma.service.ts` | Managed PrismaClient with Prisma 7 driver adapter (`@prisma/adapter-pg`). Wraps `$connect`/`$disconnect` in lifecycle hooks |
| `CacheService` | `infrastructure/cache/cache.service.ts` | ioredis client for caching + health checks (BullMQ has its own connections). Exposes `ping()` |
| `QueueService` | `infrastructure/queue/queue.service.ts` | BullMQ producer. Lazily creates queues. `enqueue(queue, jobType, jobId, data)` — jobId MUST match `ProcessingJob.id` for idempotency |
| `StorageService` | `infrastructure/storage/storage.service.ts` | **Placeholder** — `getSignedUrl` throws "not implemented". R2 upload pipeline is Phase 1 |

### 3.5 Common Layer

**Constants:**
| File | Contents |
|---|---|
| `error-codes.constant.ts` | `INTERNAL_ERROR`, `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE` |
| `queues.constant.ts` | Re-exports `QUEUE_NAMES`, `JOB_TYPES` from `@serendeva/types` |
| `roles.constant.ts` | Re-exports `ROLES`, `Role` from `@serendeva/types` |

**Decorators:**
| Decorator | Purpose |
|---|---|
| `@Roles(...)` | SetMetadata for RBAC (consumed by `RolesGuard`) |
| `@CurrentUser()` | Extracts `{ id, role }` from `req.user` |
| `@ApiPaginated()` | Swagger doc for pagination query params |

**Guards:**
| Guard | Purpose | Status |
|---|---|---|
| `JwtAuthGuard` | Extends `AuthGuard('jwt')` from `@nestjs/passport` | Scaffolded (needs JWT strategy registered in AuthModule) |
| `RolesGuard` | Checks `@Roles()` metadata against `req.user.role` | Fully implemented |

**Interceptors:**
| Interceptor | Purpose |
|---|---|
| `TransformInterceptor` | Wraps returns in `{ success: true, data, meta? }` (bypasses `/health`) |
| `LoggingInterceptor` | Per-request timing debug log |
| `TimeoutInterceptor` | 30s timeout (configurable) |

**Other:**
| File | Purpose |
|---|---|
| `all-exceptions.filter.ts` | Global filter — shapes every error into `{ success: false, error }` envelope |
| `zod-validation.pipe.ts` | Validates runtime data against a Zod schema |
| `response.util.ts` | `success()`, `paginated()`, `failure()` helpers |

---

## 4. API Routes

### 4.1 Live Routes

| Method | Path | Module | Auth | Purpose |
|---|---|---|---|---|
| GET | `/health` | Health | No | Liveness probe → `{ status: "ok" }` |
| GET | `/health/ready` | Health | No | Readiness probe → `{ status, checks: { database, redis } }` |
| GET | `/docs` | Swagger | No | Swagger UI |

### 4.2 Planned Routes (Phase 1 spec — not yet implemented)

**Auth** (`/api/v1/auth`):
| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account, return tokens |
| POST | `/auth/login` | Authenticate, receive token pair |
| POST | `/auth/refresh` | Exchange refresh token |
| POST | `/auth/logout` | Revoke refresh token |
| POST | `/auth/verify-email` | Confirm email |
| POST | `/auth/resend-verification` | Re-send verification email |
| POST | `/auth/forgot-password` | Send reset email |
| POST | `/auth/reset-password` | Reset password with token |

**User** (`/api/v1/users`): profile CRUD + body metrics (consumer-private, never exposed to vendors)

**Wardrobe** (`/api/v1/wardrobe/garments`): CRUD + image upload + `garment:process` enqueue

**Avatar** (`/api/v1/avatar`): `avatar:generate` enqueue + status polling

**Outfit** (`/api/v1/outfits`): CRUD + `outfit:recommend` enqueue

**Calendar** (`/api/v1/calendar/events`): CRUD + Google Calendar sync

**Vendor** (`/api/v1/vendors`): B2B management (Phase 2)

**Analytics** (`/api/v1/analytics`): k-anonymized aggregates (Phase 2)

**Size** (`/api/v1/sizes`): cross-vendor size mapping (Phase 1/2)

**Notifications** (`/api/v1/notifications`): WebSocket + push (Phase 1)

---

## 5. Database Schema (23 tables)

```
User ──┬── BodyMetrics         (1:1, sensitive — isolated)
       ├── RefreshToken        (1:N, SHA-256 hashed only)
       ├── Avatar              (1:1)
       ├── Garment ──┬── GarmentMetadata   (1:1)
       │              └── Garment3DAsset   (1:1)
       ├── Outfit ──┬── OutfitItem         (1:N, XOR garmentId/catalogItemId)
       │             ├── OutfitSchedule     (1:N)
       │             ├── OutfitHistory      (1:N)
       │             └── OutfitItem ── SizeRecommendation (1:1)
       ├── CalendarEvent      (1:N)
       ├── CalendarConnection  (1:1, OAuth tokens encrypted)
       ├── UserPreference      (1:N)
       ├── VendorMember        (1:1, if vendor)
       └── ProcessingJob       (1:N)

Vendor ─┬── CatalogItem ──┬── Catalog3DAsset (1:1)
         │                  └── CatalogEvent  (1:N, analytics)
         ├── VendorMember (1:N)
         └── SizeChart    (1:N)
```

**Enums:** `Role`, `GarmentStatus`, `AvatarStatus`, `GarmentCategory`, `GarmentStyle`, `Season`, `Occasion`, `OutfitSource`, `JobStatus`, `CatalogEventType`

---

## 6. Cross-Repo Contract (with `serendeva-ai`)

**Single source of truth:** `packages/types/src/contracts.ts` — Zod schemas for all BullMQ job payloads, result envelopes, and WebSocket events.

**Queues:** `garment`, `body`, `avatar`, `outfit`, `catalog`, `platform`
**Job types:** `garment:process`, `garment:generate-3d`, `body:measure`, `avatar:generate`, `outfit:recommend`, `catalog:process`, `user:purge`, `email:send`, etc.

**Flow:**
1. API enqueues a job with `QueueService.enqueue()` → BullMQ on Redis
2. AI worker picks it up, processes, and returns the result envelope as the BullMQ return value (the signed `POST /internal/jobs/:id/callback` is a fallback that no worker handler uses today)
3. The API's `QueueEvents` listener updates the `ProcessingJob` record and notifies the client via WebSocket

---

## 7. The Web App — Next.js 15 (marketing site + vendor portal)

**Who uses what (2026-11-14):** general users use the mobile app only; the web app has no consumer features. The web app is (1) the public marketing and branding site (the landing page) and (2) the vendor portal, for vendors only. The vendor routes below are placeholders. The dashboard and catalog pages currently read the signed-in user's own wardrobe, stats and avatar (`useGarments`, `useWardrobeStats`, `useAvatar`) because they were built before the `vendor` module existed; that is interim and must be re-pointed to vendor catalog data.

**Routes:**
| Path | Purpose | Status |
|---|---|---|
| `/` | Landing page | Placeholder |
| `/login` | Vendor login | Placeholder |
| `/register` | Vendor sign-up | Placeholder |
| `/dashboard` | Overview | Placeholder |
| `/dashboard/catalog` | Catalog management | Placeholder |
| `/dashboard/catalog/[id]` | Item detail | Placeholder |
| `/dashboard/analytics` | B2B analytics | Placeholder |
| `/dashboard/settings` | Vendor settings | Placeholder |
| `/dashboard/api-keys` | API key management | Placeholder |

**Stack:** Next.js 15 App Router, CSS Modules, TanStack Query (wired via `lib/api.ts` → `@serendeva/api-client`)

---

## 8. The Mobile App — Expo SDK 53

**Screens (Expo Router):**
| Path | Purpose | Status |
|---|---|---|
| `/` | Index redirect | Placeholder |
| `/login` | Consumer login | Placeholder |
| `/register` | Consumer sign-up | Placeholder |
| `/(tabs)/wardrobe` | Wardrobe management | Placeholder |
| `/(tabs)/outfits` | Outfit browsing | Placeholder |
| `/(tabs)/try-on` | AR try-on | Placeholder |
| `/(tabs)/calendar` | Calendar + outfit planning | Placeholder |
| `/(tabs)/profile` | Profile + body metrics | Placeholder |

**Stack:** Expo Router, Zustand (stores for auth/ui), `services/api.ts` (custom fetch → `@serendeva/api-client`)

---

## 9. Use Cases (Planned, per Module)

| Use Case | Module | Flow |
|---|---|---|
| **Register account** | Auth | POST `/auth/register` → hash password (Argon2id) → create User → issue JWT pair → return tokens |
| **Login** | Auth | POST `/auth/login` → verify password → check rate limit → issue JWT pair (access 15m + refresh 7d) → rotate refresh token family |
| **Manage wardrobe** | Wardrobe | CRUD garments → upload image → create DB record → upload to R2 (magic-byte + sharp re-encode) → enqueue `garment:process` → poll status |
| **Generate avatar** | Avatar | Upload body photos → enqueue `avatar:generate` → worker creates 3D mesh → store R2 keys → update Avatar record → notify via WS |
| **Get outfit recommendations** | Outfit | POST `/outfits/recommend` → enqueue `outfit:recommend` with user's garments + calendar + weather → worker runs FIM → return ranked suggestions |
| **Plan outfit for event** | Calendar | CRUD events → Google Calendar sync → link outfits to events → schedule notifications |
| **Vendor catalog** | Vendor | B2B CRUD for catalog items → R2 image management → analytics tracking |
| **B2B analytics** | Analytics | Aggregate CatalogEvents → k-anonymize (k≥20) → expose vendor dashboard |
| **Size recommendation** | Size | Compare user BodyMetrics with vendor SizeChart → recommend best fit → display confidence |
| **Email verification** | Auth | Generate 32-byte token → store hashed → email link → verify → mark user verified |
| **Password reset** | Auth | Generate token → email → reset → revoke all refresh token families → force re-login |

---

## 10. Data Flow Patterns

### Synchronous Request (read)
```
Client → NestJS Controller → Service → PrismaService → PostgreSQL
                                   ↘ CacheService (Redis) ← optional caching
    ← TransformInterceptor ← { success: true, data }
```

### Async Job (write / heavy work)
```
Client → Controller → Service
                        ├── Create DB record (ProcessingJob + domain record)
                        ├── Upload to R2 (StorageService)
                        ├── Update record → PROCESSING status
                        └── QueueService.enqueue() → BullMQ → Redis
                                                              ↓
                              AI Worker (serendeva-ai) picks up
                                                              ↓
                              result = BullMQ return value (QueueEvents)
                                                              ↓
                        Service.handleResult() → updates DB → WS notify→ Client
```

### Orchestration Flow (outfit recommend)
```
Client → OutfitController.recommend()
  → OutfitService.recommend()
    ├── Fetch user's garments (Prisma)
    ├── Fetch today's calendar event
    ├── Fetch weather (external API)
    ├── Enqueue outfit:recommend (QueueService)
    └── Return { jobId, status: "QUEUED" }

Worker → processes → POST callback
  → OutfitService.handleRecommendResult()
    ├── Store outfit suggestions (Prisma)
    ├── Emit WS_EVENTS.OUTFIT_SUGGESTED
    └── Mark ProcessingJob COMPLETED
```

---

## 11. Security Architecture

| Concern | Mechanism |
|---|---|
| **Password storage** | Argon2id (mem=64KiB, time=3, par=4) — not bcrypt |
| **Access tokens** | JWT, 15m TTL, stored in-memory (web) / Secure MMKV (mobile) |
| **Refresh tokens** | SHA-256 hashed in DB, 7d TTL, rotation with familyId reuse detection (stolen token → revoke entire family) |
| **Body metrics** | Consumer-private — NEVER exposed to any API, even SUPER_ADMIN. Isolated in `BodyMetrics` model |
| **Body photos** | Transient — only in `tmp/body-photos/`, auto-deleted after processing. No DB column references them |
| **OAuth tokens** | AES-256-GCM encrypted at application layer before DB storage |
| **Image uploads** | Magic-byte check + `sharp` re-encode (strips EXIF/GPS) before R2 storage |
| **Rate limiting** | Auth: 5/min, Upload: 10/min, Read: 100/min, AI: 20/min, B2B: 1000/min |
| **Audit log** | All admin access to consumer content is audit-logged |
| **DB secrets** | `INTERNAL_SERVICE_SECRET` for cross-service calls; never log passwords/tokens |

---

## 12. Key Conventions

| Convention | Rule |
|---|---|
| **Layering** | Controller → Service → Repository. Controllers are **thin** (HTTP only) |
| **No cross-app imports** | `apps/*` never import from each other. Share via `@serendeva/*` |
| **Prisma only** | No raw SQL in app code (except CHECK constraints in migration SQL) |
| **R2 keys, not URLs** | DB stores object keys. Signed URLs (1h) are minted at response time |
| **Money** | `Decimal` column type, never `Float` |
| **Enums** | `const` objects, never TS `enum` |
| **No `any`** | Use `unknown` + narrow |
| **No `!`** | Use proper null checks / optional chaining |
| **Validation** | Zod in `@serendeva/types` + class-validator/nestjs-zod DTOs at the NestJS boundary |
| **Response envelope** | `{ success: true, data, meta? }` / `{ success: false, error }` |
| **Errors** | Custom exception classes → global exception filter formats output |

---

## 13. Git Workflow

```
main ← always deployable, protected, tagged
  └── develop ← integration branch (current)
        ├── feature/SEV-<n>-<kebab-summary>
        ├── fix/SEV-<n>-<kebab-summary>
        └── chore/SEV-<n>-<kebab-summary>
release/vX.Y.Z  ← cut from develop to stabilise
hotfix/vX.Y.Z   ← off main for urgent fixes
```

- Feature branches off `develop`
- Commits: Conventional Commits (`feat:`, `fix:`, `chore:`, etc.) enforced by commitlint
- PRs: squash-merge back into `develop`, ≤ 2000 lines
- No direct pushes to `main` or `develop`

---

## 14. Testing

| Layer | Tool | What | Status |
|---|---|---|---|
| Unit | Vitest | Pure business logic, mocked dependencies | 1 spec file exists (`response.util.spec.ts`) |
| Integration | Vitest | Real DB (test containers) | Not yet written |
| E2E | Vitest + SuperTest | Full HTTP flows | Health E2E exists (from scaffold) |
| Web E2E | Playwright | Full browser tests | Not yet written |

---

## 15. Infrastructure

| Component | Technology | Hosting |
|---|---|---|
| API | NestJS (Node) | Droplet A (DigitalOcean) |
| Web | Next.js | Droplet A (DigitalOcean) |
| Mobile | React Native / Expo | App Store + Play Store |
| Database | PostgreSQL 17 | Self-hosted (Droplet A or managed) |
| Cache | Redis 7 (Valkey) | Self-hosted (Droplet A) / Upstash |
| Object Storage | Cloudflare R2 | Cloudflare |
| Async Queue | BullMQ | Redis (same Redis) |
| AI Worker | Python FastAPI | Droplet B (DigitalOcean) |

---

*Generated from codebase at Phase 0 completion (2026-07-13). All feature modules are stubs awaiting Phase 1 implementation.*
