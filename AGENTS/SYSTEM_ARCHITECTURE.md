# Séréndeva — System Architecture

> Core backend architecture, service topology, and infrastructure design.

---

## 1. High-Level Architecture

Séréndeva follows a **Modular Monolith + one detached AI worker** topology (not full microservices) to optimize for a small team, fast iteration, and minimum cost — while keeping the door open for future service extraction.

> **Repository & host boundary (important).** All AI/Python code — the **worker** *and* the **Fashion Intelligence Model (FIM)** — lives in a **single separate GitHub repository (`serendeva-ai`) deployed to its own DigitalOcean droplet**. It is *not* part of this monorepo and *not* co-located with the API. The core backend (this repo, `serendeva-platform`) and `serendeva-ai` are two independently deployable units that communicate only through a shared **Upstash Redis (BullMQ)** queue and **Cloudflare R2** object storage. The worker↔FIM call is *internal* to `serendeva-ai`. See [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md) for the two-repo contract and workflow.

```
┌──────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                  │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────────────┐     │
│  │ Mobile App  │  │  B2B Portal  │  │   Native AR Module       │     │
│  │ React Native│  │   Next.js    │  │  Kotlin (Android)        │     │
│  │ (Expo)      │  │              │  │  Swift (iOS) via JSI     │     │
│  └──────┬──────┘  └──────┬───────┘  └────────────┬─────────────┘     │
│         │                │                       │                   │
└─────────┼────────────────┼───────────────────────┼───────────────────┘
          │                │                       │
          ▼                ▼                       ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       API GATEWAY (NestJS)                           │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐     │
│  │                    Middleware Pipeline                      │     │
│  │  Rate Limiting → Helmet → CORS → JWT Auth → RBAC Guard      │     │
│  └─────────────────────────────────────────────────────────────┘     │
│                                                                      │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐ ┌────────────┐              │
│  │  Auth    │ │ Wardrobe │ │  Outfit   │ │  Calendar  │              │
│  │  Module  │ │  Module  │ │  Module   │ │  Module    │              │
│  └──────────┘ └──────────┘ └───────────┘ └────────────┘              │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐ ┌────────────┐              │
│  │  Avatar  │ │  Vendor  │ │ Analytics │ │   Admin    │              │
│  │  Module  │ │  Module  │ │  Module   │ │  Module    │              │
│  └──────────┘ └──────────┘ └───────────┘ └────────────┘              │
│                                                                      │
└───────────┬──────────────────────────────┬───────────────────────────┘
            │                              │
            ▼                              ▼
┌──────────────────────┐     ┌──────────────────────────────────────┐
│   DATA LAYER         │     │   ASYNC PROCESSING LAYER             │
│                      │     │                                      │
│  ┌────────────────┐  │     │  ┌────────────┐  ┌───────────────┐   │
│  │  PostgreSQL    │  │     │  │  Redis /   │  │  BullMQ       │   │
│  │  (self-hosted) │  │     │  │  Valkey    │  │  Job Queues   │   │
│  │  via Prisma    │  │     │  │            │  │               │   │
│  └────────────────┘  │     │  └────────────┘  └───────┬───────┘   │
│  ┌────────────────┐  │     │                          │           │
│  │  Cloudflare R2 │  │     │                          ▼           │
│  │  (Object Store)│  │     │  ┌──────────────────────────────┐    │
│  └────────────────┘  │     │  │   AI Worker Service          │    │
│                      │     │  │   (Python FastAPI)           │    │
└──────────────────────┘     │  │                              │    │
                             │  │  • Background Removal        │    │
                             │  │  • Garment Classification    │    │
                             │  │  • 3D Mesh Generation        │    │
                             │  │  • Body Landmark Detection   │    │
                             │  │  • Size Estimation           │    │
                             │  │  • Outfit Recommendation     │    │
                             │  └──────────────────────────────┘    │
                             └──────────────────────────────────────┘
```

---

## 2. Service Breakdown

### 2.1 API Gateway — NestJS (TypeScript)

The **single entry point** for all client requests. Handles:

| Responsibility | Implementation |
|---|---|
| **Authentication** | JWT (access + refresh tokens) via `@nestjs/jwt` |
| **Authorization** | RBAC guards (`@Roles('consumer', 'vendor', 'admin')`) |
| **Rate Limiting** | `@nestjs/throttler` — per-route and per-user limits |
| **Validation** | `class-validator` + `class-transformer` with Zod schemas in shared package |
| **Business Logic** | Domain services organized by NestJS modules |
| **Task Dispatch** | Enqueue heavy jobs (3D generation, AI inference) to BullMQ |
| **WebSocket** | Real-time notifications for job completion (asset ready, recommendation generated) |

### 2.2 AI Worker Service — Python FastAPI *(separate repo `serendeva-ai` + separate droplet)*

A **separate deployable** (`serendeva-ai` repo — which also houses the FIM — on its own DigitalOcean droplet) that handles CPU/GPU-intensive work. It is fully decoupled from the API's event loop and lifecycle — it can be redeployed, scaled, or restarted without touching the core backend.

> **MVP runs on CPU, not GPU.** For Stage 1 the worker runs on a **CPU droplet** (see [`TECH_STACK.md` §7.3](./TECH_STACK.md)). rembg/U²-Net, MediaPipe, and FashionCLIP/ResNet inference are acceptable on CPU at MVP volume. GPU is a **Stage-2, on-demand** upgrade only — never a 24/7 GPU droplet — to keep cost minimal.

| Pipeline | Input | Output |
|---|---|---|
| **Background Removal** | Raw garment photo | Transparent PNG |
| **Garment Classification** | Transparent garment image | Category, color, style, fabric type |
| **3D Garment Generation** | Processed garment image + measurements | GLB mesh with UV mapping |
| **Body Landmark Detection** | User photo (front + side) | 33+ body landmarks + measurements |
| **Avatar Generation** | Body landmarks + measurements | Parametric GLB mesh |
| **Size Estimation** | User measurements + vendor size chart | Recommended size per vendor |
| **Outfit Recommendation** | User profile + context (event, weather) | Ranked outfit combinations |

**Communication Flow (cross-host):**
1. Client uploads image → NestJS **creates the DB record first** (status `UPLOADING`), then validates (magic bytes, dimensions), **re-encodes with `sharp` (EXIF/GPS stripped)**, and streams the asset to R2 — record-before-object is what keeps DB↔R2 reconcilable (`DATA_LIFECYCLE.md` §2, §5)
2. NestJS enqueues a job to **BullMQ on Upstash Redis** — payload per the envelope in `CONTRACTS_AND_EVENTS.md` §3 (asset referenced by **R2 key, never a signed URL**, which would expire in a backlog); BullMQ `jobId` == `processing_jobs.id`
3. The FastAPI worker (on its own droplet) consumes the job from the **same Upstash queue**, downloads the asset from R2, processes it, and uploads results back to R2
4. Worker reports completion via the result channel (see below), never by touching the API's memory directly
5. NestJS applies the result through an **idempotent state machine** (terminal job states are immutable — duplicate deliveries no-op; `CONTRACTS_AND_EVENTS.md` §4.3), then sends a WebSocket/push notification to the client

**How the worker reports back (it lives on a different host).** Because the worker cannot call in-process API code, it signals completion through a decoupled channel:

| Channel | Mechanism | Use |
|---|---|---|
| **Queue events (PRIMARY)** | Worker returns the result from the job handler; API's BullMQ `QueueEvents` listener persists it | The default and only channel for normal operation — no inbound network dependency on the API |
| **Signed internal webhook (fallback)** | Worker `POST`s to `POST /internal/jobs/:id/callback`, HMAC-signed (`API_DESIGN.md` §10a) | Reserved for rich intermediate side effects. Both channels feed the **same idempotent handler**, so double delivery can never double-apply |

Both hosts share only three things: **Upstash Redis** (queue), **Cloudflare R2** (assets), and the **job payload schema** (owned by `serendeva-platform`, generated into Pydantic for `serendeva-ai`). Neither repo imports the other's code. The contract is versioned and documented in [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md) §6.

### 2.3 Data Layer

#### PostgreSQL (self-hosted)

**Why self-hosted PostgreSQL (for now):**
- Runs in Docker — a **local Postgres** for development, a container on **Droplet A** for production. No managed-provider cold starts.
- **Neon is dropped for the current phase:** its free-tier cold starts (300–800 ms on the first query after idle) made the dev loop sluggish and silently blew the latency budgets.
- ACID-compliant transactions; full, unrestricted SQL and extension access.
- Zero marginal cost at MVP (co-located on Droplet A); **revisit a managed Postgres** (e.g. DO Managed DB) at Stage 2 when read replicas + HA justify the ops trade-off (`TECH_STACK.md` §7.4).

> **Does self-hosting break the two-repo boundary? No.** The AI worker (`serendeva-ai`, Droplet B) **never connects to Postgres** — by design it holds no DB credentials and reads everything it needs from the BullMQ job payload + R2 (`CONTRACTS_AND_EVENTS.md` §3.1, `SECURITY.md` §6.2). So the database only ever needs to be reachable by the **API on the same host**; it is **not** exposed across droplets, and no separate cross-droplet DB container is required. The two things that *are* shared between the droplets stay managed/networked: **Redis/BullMQ** (Upstash in prod — a Redis container on Droplet A would have to be published to the public internet, which is exactly why Upstash was chosen; escape hatch: a private DO VPC with self-hosted Valkey, §8.2 of `OPERATIONS_AND_RELIABILITY.md`) and **Cloudflare R2**. The local `docker-compose` Postgres **and** Redis are dev-only conveniences (single machine, `localhost`); a locally-run worker talks to the same local Redis, never to the DB.

> **Operational gotchas (decided, not optional):** pin the Postgres major version and run it in Docker with a **persistent named volume** (never an anonymous volume — it silently discards data on container recreate); keep the data volume on encrypted disk. Size Prisma's pool below the server's `max_connections`. A single `DATABASE_URL` covers app + migrations; a PgBouncer pooler (and the `DIRECT_URL` split it requires) is a **later** add-on, not an MVP requirement. Details: `OPERATIONS_AND_RELIABILITY.md` §8.1.

#### Cloudflare R2 (Object Storage)

**Why R2:**
- **$0 egress fees** — critical for serving 3D assets (GLB, textures) to mobile clients
- S3-compatible API — easy migration if needed
- ~$0.015/GB/month storage
- Global CDN integration for low-latency asset delivery

#### Redis / Valkey (Cache + Queue)

- **BullMQ job queues** — manages async processing pipeline (queue/job registry: `CONTRACTS_AND_EVENTS.md` §2)
- **Session cache** — JWT blacklist, rate limit counters
- **API response cache** — frequently accessed outfit suggestions, wardrobe data (TTL/invalidation table: `OPERATIONS_AND_RELIABILITY.md` §6)
- Use **Upstash Redis** for serverless-compatible, pay-per-request pricing

> **Cost gotcha:** Upstash bills **per command**, and BullMQ workers poll/renew locks continuously — monitor the command count weekly and follow the connection-sharing rules in `OPERATIONS_AND_RELIABILITY.md` §8.2. Escape hatch if costs grow: both droplets can join a **DigitalOcean VPC** and self-host Valkey privately — the "queue must be external" argument below assumes no private network exists between the droplets.

---

## 3. Module Architecture (NestJS)

Each NestJS module follows **Domain-Driven Design** with clear boundaries:

```
src/
├── modules/
│   ├── auth/                    # Authentication & authorization
│   │   ├── auth.module.ts
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── strategies/          # JWT, OAuth strategies
│   │   ├── guards/              # RolesGuard, JwtAuthGuard
│   │   └── dto/                 # LoginDto, RegisterDto
│   │
│   ├── user/                    # User profile & body metrics
│   │   ├── user.module.ts
│   │   ├── user.controller.ts
│   │   ├── user.service.ts
│   │   └── dto/
│   │
│   ├── wardrobe/                # Garment CRUD & management
│   │   ├── wardrobe.module.ts
│   │   ├── wardrobe.controller.ts
│   │   ├── wardrobe.service.ts
│   │   ├── processors/         # BullMQ job processors
│   │   └── dto/
│   │
│   ├── avatar/                  # 3D avatar management
│   │   ├── avatar.module.ts
│   │   ├── avatar.controller.ts
│   │   ├── avatar.service.ts
│   │   ├── processors/
│   │   └── dto/
│   │
│   ├── outfit/                  # Outfit generation & suggestions
│   │   ├── outfit.module.ts
│   │   ├── outfit.controller.ts
│   │   ├── outfit.service.ts
│   │   └── dto/
│   │
│   ├── calendar/                # Event scheduling & Google Calendar MCP
│   │   ├── calendar.module.ts
│   │   ├── calendar.controller.ts
│   │   ├── calendar.service.ts
│   │   └── integrations/       # Google Calendar MCP client
│   │
│   ├── vendor/                  # B2B vendor management
│   │   ├── vendor.module.ts
│   │   ├── vendor.controller.ts
│   │   ├── vendor.service.ts
│   │   └── dto/
│   │
│   ├── analytics/               # B2B analytics & reporting
│   │   ├── analytics.module.ts
│   │   ├── analytics.controller.ts
│   │   ├── analytics.service.ts
│   │   └── dto/
│   │
│   └── admin/                   # System administration
│       ├── admin.module.ts
│       ├── admin.controller.ts
│       ├── admin.service.ts
│       └── dto/
│
├── common/                      # Cross-cutting concerns
│   ├── decorators/              # Custom decorators (@CurrentUser, @Roles)
│   ├── filters/                 # Exception filters (HttpExceptionFilter)
│   ├── interceptors/            # Logging, transform, timeout interceptors
│   ├── pipes/                   # Validation pipes
│   ├── guards/                  # Auth guards
│   └── middleware/              # Helmet, CORS, request logging
│
├── config/                      # Configuration management
│   ├── app.config.ts
│   ├── database.config.ts
│   ├── redis.config.ts
│   ├── storage.config.ts
│   └── config.module.ts
│
├── database/                    # Prisma client & service
│   ├── prisma.service.ts
│   └── prisma.module.ts
│
├── storage/                     # R2/S3 abstraction
│   ├── storage.service.ts
│   └── storage.module.ts
│
├── queue/                       # BullMQ configuration
│   ├── queue.service.ts
│   └── queue.module.ts
│
├── app.module.ts
└── main.ts
```

---

## 4. Communication Patterns

### 4.1 Synchronous (REST API)

- Standard CRUD operations (wardrobe items, user profile)
- Authentication endpoints
- Vendor catalog management
- API response target: **≤ 300ms** (p95)

### 4.2 Asynchronous (Job Queue)

- 3D model generation (10–60 seconds)
- AI image processing (2–10 seconds)
- Outfit recommendation generation (1–5 seconds)
- Batch vendor catalog processing

### 4.3 Real-Time (WebSocket via Socket.io)

- Job completion notifications
- Real-time outfit suggestion updates
- Admin dashboard live metrics

### 4.4 External Integrations

| Integration | Protocol | Purpose |
|---|---|---|
| Google Calendar | MCP / REST API | Read events, suggest outfits for upcoming occasions |
| Weather API | REST | Get weather for event location/date for outfit context |
| Vendor Sites | REST / Webhook | Product catalog sync, redirect attribution tracking |
| FIM (Fashion Intelligence Model) | via AI worker | Not called by the API directly — the worker (same `serendeva-ai` repo) invokes FIM in-process during recommendation jobs |

---

## 5. Deployment Architecture

Two **independent** DigitalOcean droplets, each deployed from its **own repository**, plus fully-managed external services. They share no local network — coordination is entirely through Upstash Redis + R2. This keeps the always-on footprint cheap and lets the (heavier, more volatile) AI worker scale or reboot without any API downtime.

```text
 ┌───────────────────────────────────────────────┐         ┌─────────────────────────────────────────────────┐
 │   DROPLET A — App  (repo: serendeva-platform) │         │   DROPLET B — AI  (repo: serendeva-ai)          │
 │   General Purpose / Basic · always-on         │         │   CPU-Optimized · scalable                      │
 │                                               │         │                                                 │
 │   ┌──────────┐  ┌──────────┐  ┌──────────┐    │         │   ┌─────────────────────────────────────────┐   │
 │   │ NestJS   │  │ Next.js  │  │ Nginx    │    │         │   │  worker: FastAPI + BullMQ consumer :8000│   │
 │   │ API :3001│  │ Web :3000│  │ :80/443  │    │         │   │  • Background removal (rembg)           │   │
 │   └──────────┘  └──────────┘  └────┬─────┘    │         │   │  • Garment classification               │   │
 │        Docker Compose (SSL, proxy) │          │         │   │  • Body landmark detection (MediaPipe)  │   │
 └────────────────┬───────────────────┼──────────┘         │   │  • 3D mesh generation · size estimation │   │
                  │                   │                    │   └───────────────────┬─────────────────────┘   │
                  │                   │                    │      internal call     ▼                        │
                  │                   │                    │   ┌─────────────────────────────────────────┐    │
                  │                   │                    │   │  fim: Fashion Intelligence Model (recs) │    │
                  │                   │                    │   └─────────────────────────────────────────┘    │
                  │                   │                    │        Docker Compose · (GPU: Stage-2, on-demand)│
                  │                   │                    └────────────────┬─────────────────────────────────┘
                  │                   │                                     │
                  ▼                   ▼                                     ▼
        ┌──────────────┐     ┌──────────────┐  ┌──────────────┐
        │  PostgreSQL  │     │  Upstash     │  │ Cloudflare   │
        │ (self-hosted)│     │  Redis       │◀─┤     R2       │
        │ (Droplet A)  │     │  (BullMQ)    │  │ (Object Store│
        └──────────────┘     └──────┬───────┘  └──────────────┘
                                    │  ▲
                                    └──┴──────────────────────────
                        Both droplets connect to the SAME Upstash queue + R2 bucket.
                        worker → fim is an in-process call inside serendeva-ai (no network contract).
```

**Why the queue is external (Upstash), not a container.** With two droplets, a Redis instance living inside Droplet A would have to be exposed over the public internet for the worker to reach it. Using **Upstash Redis** (already the chosen provider) means both hosts are *clients* of a managed, TLS-secured, scale-to-zero queue — no self-hosted Redis to secure, patch, or expose.

### Container Strategy

**Droplet A — App** (`serendeva-platform`):

| Container | Base Image | Resources |
|---|---|---|
| `api` (NestJS) | `node:22-alpine` | 512MB RAM, 0.5 CPU |
| `web` (Next.js) | `node:22-alpine` | 256MB RAM, 0.25 CPU |
| `nginx` | `nginx:alpine` | 64MB RAM |

**Droplet B — AI** (`serendeva-ai`, documented in that repo):

| Container | Base Image | Resources |
|---|---|---|
| `worker` (FastAPI + BullMQ consumer) | `python:3.12-slim` | 4–8GB RAM, 2–4 dedicated vCPU (MVP, CPU-only) |
| `fim` (recommendation model) | `python:3.12-slim` | co-located at MVP; own box/GPU only when justified |

> Redis is **no longer a self-hosted container** — it is managed Upstash, reachable by both droplets over TLS.

---

## 6. Data Flow Diagrams

### 6.1 Garment Upload Flow

```
User → Mobile App → POST /wardrobe/garments (image)
                         │
                         ▼
                    NestJS API
                    ├── Create garment record FIRST (status: UPLOADING)
                    ├── Validate image (size, magic bytes, dimensions)
                    ├── Re-encode via sharp (strips EXIF/GPS) & stream to R2
                    ├── Update record (status: PROCESSING)
                    ├── Enqueue job: garment:process (jobId == ProcessingJob.id)
                    └── Return garmentId + jobId + status (202)
                         │
                         ▼
                    BullMQ Queue
                         │
                         ▼
                    FastAPI Worker
                    ├── Download image from R2
                    ├── Remove background
                    ├── Classify garment (category, color, style)
                    ├── Generate 3D mesh (if enabled)
                    ├── Upload processed assets to R2
                    └── Update job status: COMPLETED
                         │
                         ▼
                    WebSocket → Mobile App
                    └── "Your garment is ready!"
```

### 6.2 Outfit Recommendation Flow

```
User → "What should I wear tomorrow?"
         │
         ▼
    NestJS API
    ├── Fetch user profile (skin tone, preferences, body metrics)
    ├── Fetch user's wardrobe items
    ├── Check calendar for tomorrow's events (Google Calendar MCP)
    ├── Fetch weather for user's location
    ├── Check outfit history (avoid repetition)
    ├── Enqueue job: GENERATE_OUTFIT
    └── Return jobId
         │
         ▼
    FastAPI Worker (calls FIM service)
    ├── Input: user profile + wardrobe + context
    ├── Generate ranked outfit combinations
    ├── Include vendor suggestions for wardrobe gaps
    ├── Filter vendor items by delivery feasibility
    └── Return ranked results
         │
         ▼
    WebSocket → Mobile App
    └── Display outfit suggestions with try-on preview
```

---

## 7. Scalability Considerations

| Dimension | Current (Stage 1) | Future (Stage 2+) |
|---|---|---|
| **API** | Single NestJS instance (Droplet A) | Horizontal scaling behind load balancer |
| **Workers** | Single CPU FastAPI worker (Droplet B) | Scale Droplet B vertically → then multiple workers → then **on-demand GPU** droplet(s) for 3D |
| **Database** | Self-hosted Postgres on Droplet A (Docker) | Dedicated/managed Postgres with read replicas |
| **Cache/Queue** | Upstash Redis (shared by both droplets) | Upstash Redis Pro / cluster |
| **Storage** | Cloudflare R2 | R2 + CDN edge caching |
| **Monitoring** | Basic logs | Prometheus + Grafana + Sentry |

---

## 8. Error Handling Strategy

| Layer | Strategy |
|---|---|
| **API** | Global exception filter → standardized error responses (with `requestId`) |
| **Jobs** | BullMQ retry (3 attempts, exponential backoff; `retryable: false` short-circuits) → failed-set DLQ + runbook (`OPERATIONS_AND_RELIABILITY.md` §4) |
| **Job results** | Idempotent state machine — terminal states immutable, duplicate deliveries no-op (`CONTRACTS_AND_EVENTS.md` §4.3) |
| **External APIs** | Circuit breaker pattern (`opossum`) → graceful degradation (timeout table: `OPERATIONS_AND_RELIABILITY.md` §7) |
| **Database** | Transaction rollback on failure → idempotent operations |
| **DB ↔ R2 consistency** | Record-before-object ordering + nightly orphan sweeper (`DATA_LIFECYCLE.md` §5) |
| **Client** | Optimistic updates with rollback → retry with backoff; reconcile jobs on WS reconnect |
