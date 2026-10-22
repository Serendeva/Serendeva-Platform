# Séréndeva — Agent Guidelines

> Instructions for AI coding agents (Gemini, Claude, Copilot, etc.) working on this codebase.

---

## 1. Project Context

You are working on **Séréndeva**, an AI-powered digital wardrobe and fashion intelligence platform. Before writing any code, read and internalize these documents:

| Document | Location | Purpose |
|---|---|---|
| **Progress Tracker** | `PROGRESS.md` (repo root) | **Read first & keep current** — what exists now vs. what's planned; the next unchecked item is your starting point |
| Project Idea | `AGENTS/PROJECT_IDEA.md` | Full vision, roadmap, and feature scope |
| System Architecture | `AGENTS/SYSTEM_ARCHITECTURE.md` | Service topology, data flows, module structure |
| Tech Stack | `AGENTS/TECH_STACK.md` | Justified technology choices |
| Security | `AGENTS/SECURITY.md` | Auth, RBAC, data protection |
| Code Standards | `AGENTS/CODE_STANDARDS.md` | Conventions, patterns, testing |
| Folder Structure | `AGENTS/FOLDER_STRUCTURE.md` | Monorepo layout and file organization |
| Database Schema | `AGENTS/DATABASE_SCHEMA.md` | Prisma schema and entity relationships |
| API Design | `AGENTS/API_DESIGN.md` | REST endpoint contracts and error codes |
| Repository Management | `AGENTS/REPOSITORY_MANAGEMENT.md` | Multi-repo topology, branching, releases, cross-repo contract |
| Contracts & Events | `AGENTS/CONTRACTS_AND_EVENTS.md` | **Canonical registry**: queue/job/event names, payload & result shapes, WS contract, R2/Redis key schemes |
| Operations & Reliability | `AGENTS/OPERATIONS_AND_RELIABILITY.md` | Latency budgets, health/observability, job failures & DLQ, quotas, caching, provider gotchas, DR |
| Data Lifecycle | `AGENTS/DATA_LIFECYCLE.md` | Retention, transient body photos, upload sanitization, account deletion, DB↔R2 consistency, anonymization |

> **Repo boundary you must respect:** This is the **`serendeva-platform`** monorepo (core API, web, mobile, shared packages). **All AI/Python code — the worker AND the FIM model — lives in the separate `serendeva-ai` repository on its own host.** None of it lives here.

---

## 2. Critical Rules (MUST FOLLOW)

### 2.1 Architecture Rules

- **ALWAYS** keep `PROGRESS.md` (repo root) current — read it before starting to find the next unchecked item; after finishing a verified unit of work tick its box and add a dated Changelog line. It is the source of truth for project state.
- **ALWAYS** read [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) before any UI work; **NEVER** hardcode colours, fonts, spacing, radii or durations — use `@serendeva/ui` tokens and the component kit, and ship every state (loading/empty/error), both themes, and WCAG 2.2 AA.
- **NEVER** create a new top-level directory without explicit instruction
- **ALWAYS** place code in the correct `apps/` or `packages/` directory
- **NEVER** duplicate types — use `@serendeva/types` for shared types
- **NEVER** import from other apps directly — use shared packages
- **ALWAYS** follow the module structure: `controller → service → repository`
- **NEVER** put business logic in controllers — controllers are thin
- **NEVER** use raw SQL — use Prisma client exclusively
- **NEVER** add Python / AI code (worker or FIM) to this repo — it belongs in `serendeva-ai`. In this repo you only **enqueue jobs** to BullMQ and **consume results** (queue events or the signed internal callback).
- **NEVER** change a BullMQ job payload shape without updating the shared contract — the worker in the other repo depends on it (see [`REPOSITORY_MANAGEMENT.md`](./REPOSITORY_MANAGEMENT.md) §"Cross-repo contract"). Job payload/result types live in `@serendeva/types` and must be versioned, additive-only changes preferred.
- **NEVER** invent a queue name, job type, WebSocket event, R2 key path, or Redis namespace — every cross-boundary name comes from the registry in [`CONTRACTS_AND_EVENTS.md`](./CONTRACTS_AND_EVENTS.md); add it there first.
- **ALWAYS** store **R2 object keys** in the database, never URLs; signed URLs (1 h) are minted in response DTOs. Job payloads carry keys too (signed URLs expire in queue backlogs).
- **ALWAYS** create the DB record **before** uploading its R2 object, and sanitize every image (magic-byte check + `sharp` re-encode, which strips EXIF/GPS) — see `DATA_LIFECYCLE.md` §2.
- **NEVER** persist body photos anywhere but `tmp/body-photos/…` (transient, auto-deleted). No schema column may reference them (SRS FR-09; `DATA_LIFECYCLE.md` §1).
- **ALWAYS** use `Decimal` for money — never `Float`.
- **ALWAYS** make job-result handling idempotent: terminal `ProcessingJob` states are immutable; duplicate deliveries no-op (`CONTRACTS_AND_EVENTS.md` §4.3).

### 2.2 TypeScript Rules

- **NEVER** use `any` — use `unknown` and narrow types
- **NEVER** use non-null assertion (`!`) — use proper null checks
- **ALWAYS** use explicit return types for public functions
- **ALWAYS** use `readonly` for properties that shouldn't change
- **ALWAYS** use `const` objects instead of TypeScript enums
- **NEVER** use `var` — use `const` by default, `let` only when reassignment is needed

### 2.3 Security Rules

- **NEVER** log sensitive data (passwords, tokens, body measurements, photos)
- **NEVER** expose internal error details to clients in production
- **NEVER** hardcode secrets — always use environment variables
- **NEVER** expose body metrics to vendor/B2B APIs — strict data isolation
- **ALWAYS** validate inputs with Zod schemas before processing
- **ALWAYS** use parameterized queries (Prisma handles this automatically)
- **ALWAYS** apply auth guards to protected endpoints

### 2.4 Performance Rules

- **ALWAYS** paginate list endpoints (max 100 items per page)
- **NEVER** fetch all records without limits
- **ALWAYS** use database indexes for frequently queried fields
- **ALWAYS** enqueue heavy operations (3D, AI) to BullMQ — never process synchronously
- **PREFER** `select` in Prisma queries to fetch only needed fields

---

## 3. Code Generation Patterns

### 3.1 When Creating a New NestJS Module

Follow this exact structure:

```bash
src/modules/{feature}/
├── {feature}.module.ts          # Register controller, service, imports
├── {feature}.controller.ts      # HTTP layer, Swagger decorators
├── {feature}.service.ts         # Business logic, validation
├── dto/
│   ├── create-{feature}.dto.ts  # Input validation (class-validator)
│   └── {feature}-response.dto.ts # Response shaping
├── processors/                  # BullMQ processors (if async work needed)
└── __tests__/
    ├── {feature}.service.spec.ts
    └── {feature}.controller.spec.ts
```

**Required boilerplate for every module:**

```typescript
// {feature}.module.ts
import { Module } from '@nestjs/common';
import { FeatureController } from './feature.controller';
import { FeatureService } from './feature.service';

@Module({
  controllers: [FeatureController],
  providers: [FeatureService],
  exports: [FeatureService], // Export if other modules need it
})
export class FeatureModule {}
```

### 3.2 When Creating a New Endpoint

1. Add Swagger decorators (`@ApiTags`, `@ApiOperation`, `@ApiResponse`)
2. Add auth guard (`@UseGuards(JwtAuthGuard)`)
3. Add role guard if needed (`@Roles(Role.CONSUMER)`)
4. Add rate limiting if needed (`@Throttle()`)
5. Validate input with DTO (class-validator)
6. Return standardized response format

### 3.3 When Creating a New Prisma Model

1. Add to `packages/database/prisma/schema.prisma`
2. Run `npx prisma migrate dev --name descriptive-name`
3. Update `@serendeva/types` with corresponding TypeScript interfaces
4. Create Zod schema in `@serendeva/types` for runtime validation

### 3.4 When Adding an External API Integration

1. Create a dedicated service class (e.g., `WeatherService`)
2. Use `@nestjs/axios` or native `fetch` for HTTP calls
3. Implement circuit breaker pattern for fault tolerance
4. Cache responses in Redis where appropriate
5. Never expose external API keys to the client

---

## 4. Naming Conventions Quick Reference

| Element | Convention | Example |
|---|---|---|
| Files | `kebab-case.type.ts` | `wardrobe.service.ts` |
| Classes | `PascalCase` | `WardrobeService` |
| Interfaces | `PascalCase` | `GarmentItem` |
| Functions | `camelCase` | `getOutfitSuggestions` |
| Constants | `SCREAMING_SNAKE_CASE` | `MAX_FILE_SIZE` |
| Env vars | `SCREAMING_SNAKE_CASE` | `DATABASE_URL` |
| DB tables | `snake_case` (Prisma maps) | `wardrobe_items` |
| API routes | `kebab-case` | `/api/v1/wardrobe-items` |
| Test files | `*.spec.ts` or `*.e2e-spec.ts` | `wardrobe.service.spec.ts` |
| DTOs | `PascalCase` + `Dto` | `CreateGarmentDto` |
| Zod schemas | `camelCase` + `Schema` | `createGarmentSchema` |

---

## 5. Common Mistakes to Avoid

### ❌ DON'T: Put business logic in controllers

```typescript
// BAD
@Post()
async create(@Body() dto: CreateGarmentDto) {
  const exists = await this.prisma.garment.findFirst({ where: { name: dto.name } });
  if (exists) throw new ConflictException();
  return this.prisma.garment.create({ data: dto });
}
```

### ✅ DO: Delegate to service

```typescript
// GOOD
@Post()
async create(@Body() dto: CreateGarmentDto, @CurrentUser() user: UserPayload) {
  return this.garmentService.create(user.id, dto);
}
```

### ❌ DON'T: Import between apps

```typescript
// BAD — importing from another app
import { UserService } from '../../apps/api/src/modules/user/user.service';
```

### ✅ DO: Use shared packages

```typescript
// GOOD — import from shared package
import { UserDto } from '@serendeva/types';
```

### ❌ DON'T: Process heavy tasks synchronously

```typescript
// BAD — blocks the event loop
@Post('generate-avatar')
async generateAvatar(@Body() dto: AvatarDto) {
  const mesh = await this.aiService.generate3DAvatar(dto); // Takes 30+ seconds!
  return mesh;
}
```

### ✅ DO: Enqueue to BullMQ

```typescript
// GOOD — async processing
@Post('generate-avatar')
async generateAvatar(@Body() dto: AvatarDto, @CurrentUser() user: UserPayload) {
  const job = await this.queue.add('avatar:generate', {
    userId: user.id,
    ...dto,
  });
  return { jobId: job.id, status: 'PROCESSING' };
}
```

---

## 6. Response Format

### Always use this standardized format:

```typescript
// Success (single item)
{
  "success": true,
  "data": { "id": "123", "name": "Blue Shirt", ... }
}

// Success (list)
{
  "success": true,
  "data": [{ ... }, { ... }],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}

// Error
{
  "success": false,
  "error": {
    "code": "GARMENT_NOT_FOUND",
    "message": "Garment with ID '123' not found",
    "timestamp": "2026-07-07T08:00:00.000Z",
    "path": "/api/v1/wardrobe/garments/123"
  }
}
```

---

## 7. Environment Variables

Each app has its own `.env` file. Never share a single `.env` across apps.

### Required for `apps/api`:

```env
# Server
PORT=3001
NODE_ENV=development

# Database
DATABASE_URL=postgresql://...

# Redis
REDIS_URL=redis://...

# JWT
JWT_SECRET=<random-256-bit>
JWT_REFRESH_SECRET=<random-256-bit>
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Storage (Cloudflare R2)
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=serendeva-assets
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com

# Auth — Google Sign-In (auth module; separate OAuth client from Calendar's below)
GOOGLE_CLIENT_ID=...

# External APIs
OPENWEATHER_API_KEY=...
GOOGLE_CALENDAR_CLIENT_ID=...
GOOGLE_CALENDAR_CLIENT_SECRET=...
```

---

## 8. PR Checklist for Agents

Before considering any code change complete, verify:

- [ ] Types are explicit (no `any`)
- [ ] Input is validated (Zod/class-validator)
- [ ] Auth guards are applied to protected endpoints
- [ ] Swagger decorators are added for new endpoints
- [ ] No sensitive data in logs
- [ ] Heavy operations are queued (not synchronous)
- [ ] Tests are written (unit + integration)
- [ ] Error handling uses custom exception classes
- [ ] Response format follows the standardized pattern
- [ ] No imports between apps (use shared packages)
- [ ] Environment variables are used (no hardcoded secrets)
- [ ] Comments exist for non-obvious logic
- [ ] Existing comments/docstrings are preserved

---

## 9. When You're Unsure

1. **Check the architecture docs** — `AGENTS/SYSTEM_ARCHITECTURE.md`
2. **Check existing patterns** — look at how similar features are implemented
3. **Ask the user** — never guess on business logic
4. **Prefer simplicity** — YAGNI over premature abstraction
5. **Log your reasoning** — explain why you chose a particular approach
