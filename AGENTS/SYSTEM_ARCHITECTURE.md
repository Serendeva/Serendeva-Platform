# Séréndeva — System Architecture

> Core backend architecture, service topology, and infrastructure design.

---

## 1. High-Level Architecture

Séréndeva follows a **Modular Monolith** architecture (not full microservices) to optimize for a small team, fast iteration, and minimum cost — while keeping the door open for future service extraction.

```
┌──────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                  │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────────────┐    │
│  │ Mobile App  │  │  B2B Portal  │  │   Native AR Module       │    │
│  │ React Native│  │   Next.js    │  │  Kotlin (Android)        │    │
│  │ (Expo)      │  │              │  │  Swift (iOS) via JSI     │    │
│  └──────┬──────┘  └──────┬───────┘  └────────────┬─────────────┘    │
│         │                │                       │                   │
└─────────┼────────────────┼───────────────────────┼───────────────────┘
          │                │                       │
          ▼                ▼                       ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       API GATEWAY (NestJS)                           │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │                    Middleware Pipeline                        │    │
│  │  Rate Limiting → Helmet → CORS → JWT Auth → RBAC Guard     │    │
│  └─────────────────────────────────────────────────────────────┘    │
│                                                                      │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐ ┌────────────┐           │
│  │  Auth    │ │ Wardrobe │ │  Outfit   │ │  Calendar  │           │
│  │  Module  │ │  Module  │ │  Module   │ │  Module    │           │
│  └──────────┘ └──────────┘ └───────────┘ └────────────┘           │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐ ┌────────────┐           │
│  │  Avatar  │ │  Vendor  │ │ Analytics │ │   Admin    │           │
│  │  Module  │ │  Module  │ │  Module   │ │  Module    │           │
│  └──────────┘ └──────────┘ └───────────┘ └────────────┘           │
│                                                                      │
└───────────┬──────────────────────────────┬───────────────────────────┘
            │                              │
            ▼                              ▼
┌──────────────────────┐     ┌──────────────────────────────────────┐
│   DATA LAYER         │     │   ASYNC PROCESSING LAYER             │
│                      │     │                                      │
│  ┌────────────────┐  │     │  ┌────────────┐  ┌───────────────┐  │
│  │  PostgreSQL    │  │     │  │  Redis /   │  │  BullMQ       │  │
│  │  (Neon)        │  │     │  │  Valkey    │  │  Job Queues   │  │
│  │  via Prisma    │  │     │  │            │  │               │  │
│  └────────────────┘  │     │  └────────────┘  └───────┬───────┘  │
│  ┌────────────────┐  │     │                          │          │
│  │  Cloudflare R2 │  │     │                          ▼          │
│  │  (Object Store)│  │     │  ┌──────────────────────────────┐  │
│  └────────────────┘  │     │  │   AI Worker Service          │  │
│                      │     │  │   (Python FastAPI)            │  │
└──────────────────────┘     │  │                              │  │
                             │  │  • Background Removal        │  │
                             │  │  • Garment Classification    │  │
                             │  │  • 3D Mesh Generation        │  │
                             │  │  • Body Landmark Detection   │  │
                             │  │  • Size Estimation           │  │
                             │  │  • Outfit Recommendation     │  │
                             │  └──────────────────────────────┘  │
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

### 2.2 AI Worker Service — Python FastAPI

A **separate process** that handles CPU/GPU-intensive work. Decoupled from the main event loop:

| Pipeline | Input | Output |
|---|---|---|
| **Background Removal** | Raw garment photo | Transparent PNG |
| **Garment Classification** | Transparent garment image | Category, color, style, fabric type |
| **3D Garment Generation** | Processed garment image + measurements | GLB mesh with UV mapping |
| **Body Landmark Detection** | User photo (front + side) | 33+ body landmarks + measurements |
| **Avatar Generation** | Body landmarks + measurements | Parametric GLB mesh |
| **Size Estimation** | User measurements + vendor size chart | Recommended size per vendor |
| **Outfit Recommendation** | User profile + context (event, weather) | Ranked outfit combinations |

**Communication Flow:**
1. Client uploads image → NestJS validates & stores in R2
2. NestJS enqueues job to BullMQ (Redis) with asset URL
3. FastAPI worker picks up job, processes, uploads result to R2
4. Worker updates job status in Redis
5. NestJS sends WebSocket notification to client with result URL

### 2.3 Data Layer

#### PostgreSQL (Neon)

**Why Neon:**
- Serverless PostgreSQL — scales to zero when idle (cost savings)
- Branch-per-PR for isolated testing environments
- ACID-compliant transactions
- Pay-per-compute model ideal for early-stage startups
- ~$0/month on free tier → ~$19/month Pro for production

#### Cloudflare R2 (Object Storage)

**Why R2:**
- **$0 egress fees** — critical for serving 3D assets (GLB, textures) to mobile clients
- S3-compatible API — easy migration if needed
- ~$0.015/GB/month storage
- Global CDN integration for low-latency asset delivery

#### Redis / Valkey (Cache + Queue)

- **BullMQ job queues** — manages async processing pipeline
- **Session cache** — JWT blacklist, rate limit counters
- **API response cache** — frequently accessed outfit suggestions, wardrobe data
- Use **Upstash Redis** for serverless-compatible, pay-per-request pricing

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
| FIM Service | gRPC / REST | Query the Fashion Intelligence Model (separate repo) |

---

## 5. Deployment Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    DigitalOcean Droplet (Ubuntu)                 │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                   Docker Compose                          │   │
│  │                                                          │   │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐              │   │
│  │  │ NestJS   │  │ FastAPI  │  │ Next.js  │              │   │
│  │  │ API      │  │ Worker   │  │ B2B Web  │              │   │
│  │  │ :3001    │  │ :8000    │  │ :3000    │              │   │
│  │  └──────────┘  └──────────┘  └──────────┘              │   │
│  │                                                          │   │
│  │  ┌──────────┐  ┌──────────┐                             │   │
│  │  │ Redis    │  │ Nginx    │  ← Reverse Proxy + SSL     │   │
│  │  │ :6379    │  │ :80/443  │                             │   │
│  │  └──────────┘  └──────────┘                             │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
          │                    │
          ▼                    ▼
   ┌──────────────┐    ┌──────────────┐
   │   Neon       │    │ Cloudflare   │
   │  PostgreSQL  │    │     R2       │
   │  (Managed)   │    │ (Object      │
   │              │    │  Storage)    │
   └──────────────┘    └──────────────┘
```

### Container Strategy

| Container | Base Image | Resources |
|---|---|---|
| `api` (NestJS) | `node:22-alpine` | 512MB RAM, 0.5 CPU |
| `worker` (FastAPI) | `python:3.12-slim` | 2GB RAM, 1 CPU (GPU optional) |
| `web` (Next.js) | `node:22-alpine` | 256MB RAM, 0.25 CPU |
| `redis` | `redis:7-alpine` | 128MB RAM |
| `nginx` | `nginx:alpine` | 64MB RAM |

---

## 6. Data Flow Diagrams

### 6.1 Garment Upload Flow

```
User → Mobile App → POST /wardrobe/garments (image)
                         │
                         ▼
                    NestJS API
                    ├── Validate image (size, format)
                    ├── Upload raw image to R2
                    ├── Create garment record (status: PROCESSING)
                    ├── Enqueue job: GARMENT_PROCESS
                    └── Return garmentId + status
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
| **API** | Single NestJS instance | Horizontal scaling behind load balancer |
| **Workers** | Single FastAPI instance | Multiple workers, GPU instances for 3D |
| **Database** | Neon free/pro tier | Neon scale tier with read replicas |
| **Cache** | Single Redis | Upstash Redis cluster |
| **Storage** | Cloudflare R2 | R2 + CDN edge caching |
| **Monitoring** | Basic logs | Prometheus + Grafana + Sentry |

---

## 8. Error Handling Strategy

| Layer | Strategy |
|---|---|
| **API** | Global exception filter → standardized error responses |
| **Jobs** | BullMQ retry (3 attempts, exponential backoff) → dead letter queue |
| **External APIs** | Circuit breaker pattern (e.g., `opossum`) → graceful degradation |
| **Database** | Transaction rollback on failure → idempotent operations |
| **Client** | Optimistic updates with rollback → retry with backoff |
