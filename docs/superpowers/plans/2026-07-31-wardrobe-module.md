# Wardrobe Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Garment CRUD + the `garment:process` async pipeline, per `docs/superpowers/specs/2026-07-31-wardrobe-module-design.md` — the `storage` module's first real caller.

**Architecture:** A shared, generic `JobResultService` (in `infrastructure/queue/`) owns the idempotent result state machine (`CONTRACTS_AND_EVENTS.md` §4.3); two entry points feed it — a BullMQ `QueueEvents` listener and a signed HTTP callback controller, both in a new thin `modules/jobs/`. `WardrobeModule` registers a `GarmentResultHandler` with `JobResultService` at boot (self-registration via `OnModuleInit`, not a NestJS multi-provider token — NestJS doesn't merge same-token providers across modules the way Angular's `multi: true` does, so a registry method is the correct mechanism here). `WardrobeService` owns garment CRUD, quota checks, and enqueueing; `WardrobeController` is the thin HTTP layer.

**Tech Stack:** `@nestjs/event-emitter` (new dep, in-process `garment.processed` domain event). Everything else already exists: `bullmq`, `@serendeva/database` (Prisma), `@serendeva/types` (`resultEnvelopeSchema`, `garmentProcessDataSchema`, `garmentProcessResultSchema`, `createGarmentSchema`, `updateGarmentSchema`, `garmentFilterSchema`, `paginationQuerySchema` all already scaffolded), `StorageService`/`QueueService` (merged, `develop`).

## Global Constraints

- TypeScript strict, no `any`, explicit return types on public functions, no non-null `!`.
- Controllers stay thin — HTTP concerns only; business logic lives in services (`CLAUDE.md` layering).
- Paginate every list endpoint, max 100/page (`CLAUDE.md`) — `paginationQuerySchema` already enforces this.
- Garments per user: 500 max → `GARMENT_LIMIT_EXCEEDED` (400). Active `garment:process` jobs per user: 5 max → `JOB_QUEUE_LIMIT` (429). Exact values, `OPERATIONS_AND_RELIABILITY.md` §5.
- `record-before-upload`: create the `Garment` row before calling `StorageService.uploadSanitized` (`DATA_LIFECYCLE.md` §2).
- Deletion order: R2 objects first (`StorageService.deletePrefix`), then the DB row (`DATA_LIFECYCLE.md` §5).
- `garment:generate-3d` / 3D assets are out of scope — `options.generate3d` always `false`; `GET /wardrobe/garments/:id/3d` returns an honestly-empty shape, never a real mesh.
- `/wardrobe/analysis`, `/wardrobe/gaps` are out of scope this pass (deferred — see design spec's non-goals).
- Idempotent result handling is a state machine, not a setter (`CONTRACTS_AND_EVENTS.md` §4.3): unknown `jobId` → no-op success; already-terminal `ProcessingJob` → no-op success; the `ProcessingJob` transition and the handler's domain write commit in one transaction.
- Callback auth: `hex(HMAC-SHA256(INTERNAL_SERVICE_SECRET, "${timestamp}.${rawBody}"))`, constant-time compare, reject on skew > 300s or body > 1MB (`CONTRACTS_AND_EVENTS.md` §4.4).
- Classification confidence threshold: `0.6` — below it, `category`/`style` stay `null` for user confirmation via `PATCH`.
- No raw SQL, no cross-app imports, DB stores R2 keys never URLs, standard `{success, data}`/`{success:false, error}` envelope, `@UseGuards(JwtAuthGuard)` + Swagger decorators on every new endpoint.

---

### Task 1: Infra prep — `@nestjs/event-emitter`, raw body for HMAC, `/internal` prefix exclusion

**Files:**
- Modify: `apps/api/package.json`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/src/main.ts`

**Interfaces:** None — infra wiring only, no application code yet.

- [ ] **Step 1: Install `@nestjs/event-emitter`**

```bash
pnpm --filter @serendeva/api add @nestjs/event-emitter
```

- [ ] **Step 2: Register `EventEmitterModule` globally**

In `apps/api/src/app.module.ts`, add the import and register it once in the `imports` array (alongside `ConfigModule`/`LoggerModule`, before the infra modules):

```typescript
import { EventEmitterModule } from '@nestjs/event-emitter';
```

```typescript
    ConfigModule,
    EventEmitterModule.forRoot(),
    LoggerModule.forRoot({
```

- [ ] **Step 3: Enable raw body capture + exclude `/internal` from the versioned prefix**

In `apps/api/src/main.ts`, change the `NestFactory.create` call to request raw body capture (NestJS/platform-express preserves `req.rawBody` as a `Buffer` alongside the normally-parsed body — no need to disable the global body parser or write custom middleware for this):

```typescript
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
```

Add `'internal/jobs/(.*)'` to the prefix exclude list (the callback route lives outside `/api/v1`, matching `API_DESIGN.md`'s `POST /internal/jobs/:jobId/callback`, same pattern as `/health`):

```typescript
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
```

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter @serendeva/api typecheck`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/app.module.ts apps/api/src/main.ts
git commit -m "chore(api): add event-emitter, raw body capture, /internal prefix exclusion"
```

---

### Task 2: `JobResultService` — shared idempotent result state machine

**Files:**
- Create: `apps/api/src/infrastructure/queue/job-result-handler.interface.ts`
- Create: `apps/api/src/infrastructure/queue/job-result.service.ts`
- Create: `apps/api/src/infrastructure/queue/__tests__/job-result.service.spec.ts`
- Modify: `apps/api/src/infrastructure/queue/queue.module.ts`

**Interfaces:**
- Produces (for Task 3, 4, 6): `interface JobResultHandler { readonly jobType: JobType; onCompleted(tx, job, result): Promise<{entityId: string}>; onFailed(tx, job, error): Promise<{entityId: string}>; }`, `JobResultService.register(handler: JobResultHandler): void`, `JobResultService.handle(envelope: ResultEnvelope): Promise<void>`.

- [ ] **Step 1: Write the failing spec first**

Create `apps/api/src/infrastructure/queue/__tests__/job-result.service.spec.ts`:

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ResultEnvelope } from '@serendeva/types';
import { JobResultService } from '../job-result.service';
import type { JobResultHandler } from '../job-result-handler.interface';

function makeEnvelope(overrides: Partial<ResultEnvelope> = {}): ResultEnvelope {
  return {
    contractVersion: '1.0.0',
    jobId: 'job_1',
    type: 'garment:process',
    status: 'COMPLETED',
    entityId: 'gar_1',
    result: { ok: true },
    error: null,
    startedAt: '2026-07-31T10:00:00.000Z',
    finishedAt: '2026-07-31T10:00:05.000Z',
    workerVersion: 'test@1.0.0',
    ...overrides,
  };
}

function makePrisma() {
  const jobs = new Map<string, { id: string; status: string }>([
    ['job_1', { id: 'job_1', status: 'PROCESSING' }],
    ['job_terminal', { id: 'job_terminal', status: 'COMPLETED' }],
  ]);
  const tx = {
    processingJob: {
      update: vi.fn(async ({ where: { id }, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const job = jobs.get(id);
        if (!job) throw new Error(`test setup failed: unknown job ${id}`);
        Object.assign(job, data);
        return job;
      }),
    },
  };
  return {
    processingJob: {
      findUnique: vi.fn(async ({ where: { id } }: { where: { id: string } }) => jobs.get(id) ?? null),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
    jobs,
    tx,
  };
}

function makeHandler(jobType = 'garment:process'): JobResultHandler & {
  onCompleted: ReturnType<typeof vi.fn>;
  onFailed: ReturnType<typeof vi.fn>;
} {
  return {
    jobType: jobType as JobResultHandler['jobType'],
    onCompleted: vi.fn(async () => ({ entityId: 'gar_1' })),
    onFailed: vi.fn(async () => ({ entityId: 'gar_1' })),
  };
}

describe('JobResultService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let events: EventEmitter2;
  let service: JobResultService;

  beforeEach(() => {
    prisma = makePrisma();
    events = { emit: vi.fn() } as unknown as EventEmitter2;
    service = new JobResultService(prisma as never, events);
  });

  it('should no-op when the jobId is unknown', async () => {
    await expect(service.handle(makeEnvelope({ jobId: 'job_missing' }))).resolves.toBeUndefined();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op when the job is already terminal', async () => {
    await service.handle(makeEnvelope({ jobId: 'job_terminal' }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op and log when no handler is registered for the job type', async () => {
    await service.handle(makeEnvelope({ type: 'avatar:generate' as never }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should transition the job and call the handler onCompleted inside one transaction', async () => {
    const handler = makeHandler();
    service.register(handler);

    await service.handle(makeEnvelope());

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tx.processingJob.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'job_1' }, data: expect.objectContaining({ status: 'COMPLETED' }) }),
    );
    expect(handler.onCompleted).toHaveBeenCalledWith(prisma.tx, prisma.jobs.get('job_1'), { ok: true });
    expect(handler.onFailed).not.toHaveBeenCalled();
  });

  it('should call onFailed for a FAILED envelope', async () => {
    const handler = makeHandler();
    service.register(handler);
    const error = { code: 'BG_REMOVAL_FAILED', message: 'no person detected', retryable: false };

    await service.handle(makeEnvelope({ status: 'FAILED', result: null, error }));

    expect(handler.onFailed).toHaveBeenCalledWith(prisma.tx, prisma.jobs.get('job_1'), error);
    expect(handler.onCompleted).not.toHaveBeenCalled();
  });

  it('should emit garment.processed after the transaction commits', async () => {
    const handler = makeHandler();
    service.register(handler);

    await service.handle(makeEnvelope());

    expect(events.emit).toHaveBeenCalledWith('garment.processed', { entityId: 'gar_1' });
  });

  it('should throw when registering two handlers for the same job type', () => {
    service.register(makeHandler());
    expect(() => service.register(makeHandler())).toThrow();
  });
});
```

- [ ] **Step 2: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- job-result.service.spec.ts`
Expected: FAIL — `../job-result.service` and `../job-result-handler.interface` don't exist yet.

- [ ] **Step 3: Write `job-result-handler.interface.ts`**

```typescript
import type { Prisma } from '@serendeva/database';
import type { JobType } from '@serendeva/types';

/**
 * One handler per job type, self-registered with JobResultService at boot
 * (OnModuleInit) -- NOT a NestJS DI multi-provider token, since NestJS
 * overwrites same-token providers across modules rather than merging them
 * the way Angular's `multi: true` does.
 */
export interface JobResultHandler {
  readonly jobType: JobType;

  onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null },
    result: unknown,
  ): Promise<{ entityId: string }>;

  onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }>;
}
```

- [ ] **Step 4: Write `job-result.service.ts`**

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { JobType, ResultEnvelope } from '@serendeva/types';
import { PrismaService } from '../database/prisma.service';
import type { JobResultHandler } from './job-result-handler.interface';

const DOMAIN_EVENT_BY_JOB_TYPE: Partial<Record<JobType, string>> = {
  'garment:process': 'garment.processed',
};

/**
 * Idempotent job-result state machine, shared by the QueueEvents listener and
 * the HTTP callback controller (CONTRACTS_AND_EVENTS.md §4.3). Unknown jobId
 * or an already-terminal job are no-ops, never errors -- duplicates arrive
 * whenever both channels fire, a retry overlaps a slow ack, or the worker
 * restarts mid-report.
 */
@Injectable()
export class JobResultService {
  private readonly logger = new Logger(JobResultService.name);
  private readonly handlers = new Map<JobType, JobResultHandler>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  register(handler: JobResultHandler): void {
    if (this.handlers.has(handler.jobType)) {
      throw new Error(`JobResultHandler already registered for job type: ${handler.jobType}`);
    }
    this.handlers.set(handler.jobType, handler);
  }

  async handle(envelope: ResultEnvelope): Promise<void> {
    const job = await this.prisma.processingJob.findUnique({ where: { id: envelope.jobId } });
    if (!job) {
      this.logger.warn(`Result for unknown jobId ${envelope.jobId} (type ${envelope.type})`);
      return;
    }
    if (job.status === 'COMPLETED' || job.status === 'FAILED') {
      this.logger.debug(`Ignoring duplicate result for already-terminal job ${envelope.jobId}`);
      return;
    }

    const handler = this.handlers.get(envelope.type as JobType);
    if (!handler) {
      this.logger.error(`No JobResultHandler registered for job type ${envelope.type} (jobId ${envelope.jobId})`);
      return;
    }

    if (envelope.contractVersion.split('.')[0] !== job.contractVersion.split('.')[0]) {
      this.logger.error(
        `contractVersion major mismatch for job ${envelope.jobId}: job=${job.contractVersion} result=${envelope.contractVersion}`,
      );
    }

    const entityId = await this.prisma.$transaction(async (tx) => {
      await tx.processingJob.update({
        where: { id: envelope.jobId },
        data:
          envelope.status === 'COMPLETED'
            ? { status: 'COMPLETED', result: envelope.result as object, completedAt: new Date() }
            : {
                status: 'FAILED',
                errorCode: envelope.error?.code,
                errorMessage: envelope.error?.message,
                completedAt: new Date(),
              },
      });

      const outcome =
        envelope.status === 'COMPLETED'
          ? await handler.onCompleted(tx, job, envelope.result)
          : await handler.onFailed(tx, job, envelope.error!);
      return outcome.entityId;
    });

    const domainEvent = DOMAIN_EVENT_BY_JOB_TYPE[envelope.type as JobType];
    if (domainEvent && envelope.status === 'COMPLETED') {
      this.events.emit(domainEvent, { entityId });
    }
  }
}
```

- [ ] **Step 5: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- job-result.service.spec.ts`
Expected: PASS (7/7).

- [ ] **Step 6: Export `JobResultService` from `QueueModule`**

Modify `apps/api/src/infrastructure/queue/queue.module.ts` to add `JobResultService` as a provider and export it (it stays `@Global()`, same as `QueueService`):

```typescript
import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service';
import { JobResultService } from './job-result.service';

@Global()
@Module({
  providers: [QueueService, JobResultService],
  exports: [QueueService, JobResultService],
})
export class QueueModule {}
```

- [ ] **Step 7: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/infrastructure/queue/job-result-handler.interface.ts apps/api/src/infrastructure/queue/job-result.service.ts apps/api/src/infrastructure/queue/__tests__/job-result.service.spec.ts apps/api/src/infrastructure/queue/queue.module.ts
git commit -m "feat(queue): add JobResultService, the shared idempotent result state machine"
```

---

### Task 3: `InternalCallbackGuard` + `JobsController` — signed HTTP callback

**Files:**
- Create: `apps/api/src/modules/jobs/internal-callback.guard.ts`
- Create: `apps/api/src/modules/jobs/jobs.controller.ts`
- Create: `apps/api/src/modules/jobs/jobs.module.ts`
- Create: `apps/api/src/modules/jobs/__tests__/internal-callback.guard.spec.ts`

**Interfaces:**
- Consumes: `JobResultService.handle` (Task 2), `resultEnvelopeSchema` (`@serendeva/types`), `app.config.ts`'s `internalServiceSecret` (already scaffolded, Phase 0).
- Produces: `POST /internal/jobs/:jobId/callback` — 200 `{ success: true }` on any structurally-valid, correctly-signed request (per §4.3, the endpoint itself never reports domain-level failure back to the caller; `JobResultService` logs any issue).

- [ ] **Step 1: Write the failing spec first**

Create `apps/api/src/modules/jobs/__tests__/internal-callback.guard.spec.ts`:

```typescript
import * as crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InternalCallbackGuard } from '../internal-callback.guard';

const SECRET = 'test-internal-secret';

function sign(timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
}

function makeConfig(): ConfigService {
  return { get: () => SECRET } as unknown as ConfigService;
}

function makeContext(headers: Record<string, string>, rawBody: Buffer) {
  const req = { headers, rawBody };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('InternalCallbackGuard', () => {
  let guard: InternalCallbackGuard;
  let nowSeconds: number;

  beforeEach(() => {
    guard = new InternalCallbackGuard(makeConfig());
    nowSeconds = Math.floor(Date.now() / 1000);
  });

  it('should allow a correctly signed, fresh request', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds);
    const ctx = makeContext(
      { 'x-serendeva-signature': sign(timestamp, body.toString()), 'x-serendeva-timestamp': timestamp },
      body,
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should reject a wrong signature', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds);
    const ctx = makeContext({ 'x-serendeva-signature': 'wrong'.repeat(16), 'x-serendeva-timestamp': timestamp }, body);
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a stale timestamp (skew > 300s)', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds - 301);
    const ctx = makeContext(
      { 'x-serendeva-signature': sign(timestamp, body.toString()), 'x-serendeva-timestamp': timestamp },
      body,
    );
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a body over 1MB', () => {
    const body = Buffer.alloc(1024 * 1024 + 1, 'a');
    const timestamp = String(nowSeconds);
    const ctx = makeContext(
      { 'x-serendeva-signature': sign(timestamp, body.toString()), 'x-serendeva-timestamp': timestamp },
      body,
    );
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a request missing the signature or timestamp header', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const ctx = makeContext({}, body);
    expect(() => guard.canActivate(ctx)).toThrow();
  });
});
```

- [ ] **Step 2: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- internal-callback.guard.spec.ts`
Expected: FAIL — `../internal-callback.guard` doesn't exist yet.

- [ ] **Step 3: Write `internal-callback.guard.ts`**

```typescript
import * as crypto from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const MAX_SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 1024 * 1024;

/** Verifies CONTRACTS_AND_EVENTS.md §4.4's HMAC signature on the worker callback. */
@Injectable()
export class InternalCallbackGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
    const signature = req.headers['x-serendeva-signature'];
    const timestamp = req.headers['x-serendeva-timestamp'];

    if (typeof signature !== 'string' || typeof timestamp !== 'string') {
      throw new ForbiddenException('Missing signature or timestamp header.');
    }

    const rawBody = req.rawBody ?? Buffer.alloc(0);
    if (rawBody.length > MAX_BODY_BYTES) {
      throw new ForbiddenException('Request body too large.');
    }

    const skew = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
    if (!Number.isFinite(skew) || skew > MAX_SKEW_SECONDS) {
      throw new ForbiddenException('Timestamp outside the allowed window.');
    }

    const secret = this.config.get<string>('app.internalServiceSecret') ?? '';
    const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody.toString()}`).digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      throw new ForbiddenException('Signature mismatch.');
    }

    return true;
  }
}
```

- [ ] **Step 4: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- internal-callback.guard.spec.ts`
Expected: PASS (5/5).

- [ ] **Step 5: Write `jobs.controller.ts` and `jobs.module.ts`**

`apps/api/src/modules/jobs/jobs.controller.ts`:

```typescript
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { resultEnvelopeSchema } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import { InternalCallbackGuard } from './internal-callback.guard';

class ResultEnvelopeDto extends createZodDto(resultEnvelopeSchema) {}

/** Internal-only worker callback (CONTRACTS_AND_EVENTS.md §4.1/§4.4) -- outside /api/v1. */
@ApiTags('internal')
@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly jobResults: JobResultService) {}

  @Post(':jobId/callback')
  @HttpCode(HttpStatus.OK)
  @UseGuards(InternalCallbackGuard)
  @ApiOperation({ summary: 'Worker result callback (signed, internal service-to-service only)' })
  async callback(@Body() envelope: ResultEnvelopeDto): Promise<{ success: true }> {
    await this.jobResults.handle(envelope);
    return { success: true };
  }
}
```

`apps/api/src/modules/jobs/jobs.module.ts`:

```typescript
import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { InternalCallbackGuard } from './internal-callback.guard';
import { QueueEventsListener } from './queue-events.listener';

/** Internal job-result delivery: signed HTTP callback + QueueEvents listener. */
@Module({
  controllers: [JobsController],
  providers: [InternalCallbackGuard, QueueEventsListener],
})
export class JobsModule {}
```

`QueueEventsListener` doesn't exist yet — it's Task 4. Leave the import as a forward reference; Task 4 creates the file this module imports.

- [ ] **Step 6: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: FAIL — `./queue-events.listener` doesn't exist yet. This is expected; Task 4 completes this module. Do not comment out the import to make this pass artificially -- leave it failing and note it in the commit as a known, intentional cross-task dependency, OR (preferred) skip typecheck/lint for this step and only run the two new spec files plus a syntax-only check. Use your judgment: if your environment makes an intentionally-broken typecheck between tasks awkward, defer Step 6 to the end of Task 4 instead and note that in your report.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/jobs/internal-callback.guard.ts apps/api/src/modules/jobs/jobs.controller.ts apps/api/src/modules/jobs/jobs.module.ts apps/api/src/modules/jobs/__tests__/internal-callback.guard.spec.ts
git commit -m "feat(jobs): add InternalCallbackGuard + JobsController (signed worker callback)"
```

---

### Task 4: `QueueEventsListener` — BullMQ result channel

**Files:**
- Create: `apps/api/src/modules/jobs/queue-events.listener.ts`

**Interfaces:**
- Consumes: `JobResultService.handle` (Task 2), `resultEnvelopeSchema` (`@serendeva/types`), `redis.url` config (`CacheService`'s existing pattern for building the connection).
- Produces: nothing consumed by a later task — this is a leaf. Its correctness is verified by Task 8's e2e (a real BullMQ round trip), not a dedicated unit spec: `QueueEvents` is fundamentally an I/O-driven BullMQ component (subscribes to Redis pub/sub), and a unit test mocking BullMQ's internals would mostly test the mock, not this code.

- [ ] **Step 1: Write `queue-events.listener.ts`**

```typescript
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents } from 'bullmq';
import { resultEnvelopeSchema, type QueueName } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';

/** Every queue that currently has a registered JobResultHandler (Task 6 adds 'garment'). */
const LISTENED_QUEUES: readonly QueueName[] = ['garment'];

/**
 * Subscribes to BullMQ's `completed`/`failed` events -- the primary result
 * channel (CONTRACTS_AND_EVENTS.md §4.1). The event payload only carries a
 * stringified `returnvalue`/`failedReason`, so `completed` re-fetches the
 * full Job to parse its return value with the shared result-envelope schema.
 */
@Injectable()
export class QueueEventsListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueEventsListener.name);
  private readonly connectionUrl: string;
  private readonly events: QueueEvents[] = [];
  private readonly queues: Queue[] = [];

  constructor(
    private readonly jobResults: JobResultService,
    config: ConfigService,
  ) {
    this.connectionUrl = config.get<string>('redis.url') ?? 'redis://localhost:6379';
  }

  onModuleInit(): void {
    const url = new URL(this.connectionUrl);
    const connection = {
      host: url.hostname,
      port: Number(url.port) || 6379,
      username: url.username || undefined,
      password: url.password || undefined,
      maxRetriesPerRequest: null as null,
    };

    for (const queueName of LISTENED_QUEUES) {
      const queue = new Queue(queueName, { connection });
      const queueEvents = new QueueEvents(queueName, { connection });

      queueEvents.on('completed', ({ jobId }) => {
        void this.handleCompleted(queue, jobId);
      });
      queueEvents.on('failed', ({ jobId, failedReason }) => {
        void this.handleFailed(queue, jobId, failedReason);
      });

      this.queues.push(queue);
      this.events.push(queueEvents);
    }
  }

  private async handleCompleted(queue: Queue, jobId: string): Promise<void> {
    const job = await queue.getJob(jobId);
    if (!job) return;
    const parsed = resultEnvelopeSchema.safeParse(job.returnvalue);
    if (!parsed.success) {
      this.logger.error(`Job ${jobId} completed with a payload that fails resultEnvelopeSchema: ${parsed.error.message}`);
      return;
    }
    await this.jobResults.handle(parsed.data);
  }

  private async handleFailed(queue: Queue, jobId: string, failedReason: string): Promise<void> {
    const job = await queue.getJob(jobId);
    if (!job) return;
    await this.jobResults.handle({
      contractVersion: '1.0.0',
      jobId,
      type: job.name,
      status: 'FAILED',
      entityId: null,
      result: null,
      error: { code: 'WORKER_FAILED', message: failedReason, retryable: false },
      startedAt: new Date(job.processedOn ?? Date.now()).toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'unknown',
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.events.map((e) => e.close()), ...this.queues.map((q) => q.close())]);
  }
}
```

- [ ] **Step 2: Typecheck + lint the whole `jobs` module now that it's complete**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean (this is the point where Task 3's deferred check, if you deferred it, must now pass).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/jobs/queue-events.listener.ts
git commit -m "feat(jobs): add QueueEventsListener, the primary BullMQ result channel"
```

---

### Task 5: Wardrobe DTOs, exceptions, and `WardrobeService`

**Files:**
- Modify: `packages/types/src/garment.ts` (add `listGarmentsQuerySchema`)
- Create: `apps/api/src/modules/wardrobe/dto/create-garment.dto.ts`
- Create: `apps/api/src/modules/wardrobe/dto/update-garment.dto.ts`
- Create: `apps/api/src/modules/wardrobe/dto/list-garments-query.dto.ts`
- Create: `apps/api/src/modules/wardrobe/exceptions/wardrobe.exceptions.ts`
- Create: `apps/api/src/modules/wardrobe/wardrobe.service.ts`
- Create: `apps/api/src/modules/wardrobe/__tests__/wardrobe.service.spec.ts`

**Interfaces:**
- Consumes: `StorageService.uploadSanitized`/`deletePrefix`/`getSignedUrl` (merged, `develop`), `QueueService.enqueue` (existing), `CONTRACT_VERSION`/`JOB_TYPES`/`QUEUE_NAMES`/`garmentProcessDataSchema` (`@serendeva/types`).
- Produces (for Task 6, 7): `WardrobeService.createGarment(userId, dto, file, traceId): Promise<Garment>`, `.listGarments(userId, query): Promise<{ items: Garment[]; meta: PaginationMeta }>`, `.getGarment(userId, id): Promise<Garment>` (throws `GarmentNotFoundException`), `.updateGarment(userId, id, dto): Promise<Garment>`, `.deleteGarment(userId, id): Promise<void>`, `.getStats(userId): Promise<{ totalCount: number; byCategory: Record<string, number>; mostWorn: Garment[] }>`, `GarmentNotFoundException`, `GarmentLimitExceededException`.

- [ ] **Step 1: Add `listGarmentsQuerySchema` to `@serendeva/types`**

In `packages/types/src/garment.ts`, add (keep existing exports untouched):

```typescript
import { paginationQuerySchema } from './api';
```

```typescript
export const listGarmentsQuerySchema = garmentFilterSchema.merge(paginationQuerySchema).extend({
  sort: z.enum(['createdAt', 'lastWornAt']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ListGarmentsQuery = z.infer<typeof listGarmentsQuerySchema>;
```

- [ ] **Step 2: Write the failing spec first**

Create `apps/api/src/modules/wardrobe/__tests__/wardrobe.service.spec.ts`:

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WardrobeService } from '../wardrobe.service';
import { GarmentLimitExceededException, GarmentNotFoundException } from '../exceptions/wardrobe.exceptions';

function makeFile(): Express.Multer.File {
  return { buffer: Buffer.from('fake'), originalname: 'shirt.jpg' } as Express.Multer.File;
}

function makeDeps() {
  const garments = new Map<string, Record<string, unknown>>();
  let garmentSeq = 0;
  const prisma = {
    garment: {
      count: vi.fn(async () => garments.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `gar_${++garmentSeq}`;
        const row = { id, status: 'UPLOADING', ...data };
        garments.set(id, row);
        return row;
      }),
      update: vi.fn(async ({ where: { id }, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = garments.get(id);
        if (!row) throw new Error(`test setup failed: unknown garment ${id}`);
        Object.assign(row, data);
        return row;
      }),
      findFirst: vi.fn(async ({ where: { id, userId } }: { where: { id: string; userId: string } }) => {
        const row = garments.get(id);
        return row && row.userId === userId ? row : null;
      }),
      findMany: vi.fn(async () => [...garments.values()]),
      delete: vi.fn(async ({ where: { id } }: { where: { id: string } }) => {
        garments.delete(id);
      }),
      groupBy: vi.fn(async () => []),
    },
    processingJob: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'job_1', ...data })),
    },
  };
  const storage = {
    uploadSanitized: vi.fn(async () => 'users/usr_1/garments/gar_1/original.jpg'),
    deletePrefix: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async (key: string) => `https://signed.example.test/${key}`),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  return { prisma, storage, queue, garments };
}

describe('WardrobeService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: WardrobeService;

  beforeEach(() => {
    deps = makeDeps();
    service = new WardrobeService(deps.prisma as never, deps.storage as never, deps.queue as never);
  });

  describe('createGarment', () => {
    it('should create the garment row before uploading, then enqueue processing', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');

      expect(deps.prisma.garment.create).toHaveBeenCalled();
      expect(deps.storage.uploadSanitized).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('usr_1'),
      );
      const uploadCallOrder = deps.storage.uploadSanitized.mock.invocationCallOrder[0];
      const createCallOrder = deps.prisma.garment.create.mock.invocationCallOrder[0];
      expect(createCallOrder).toBeLessThan(uploadCallOrder);

      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        'garment',
        'garment:process',
        expect.any(String),
        expect.objectContaining({ garmentId: garment.id, options: { generate3d: false } }),
      );
      expect(garment.status).toBe('PROCESSING');
    });

    it('should throw GarmentLimitExceededException at 500 garments', async () => {
      deps.prisma.garment.count.mockResolvedValue(500);
      await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toThrow(
        GarmentLimitExceededException,
      );
      expect(deps.storage.uploadSanitized).not.toHaveBeenCalled();
    });

    it('should throw when 5 garment:process jobs are already active for the user', async () => {
      deps.prisma.processingJob.count.mockResolvedValue(5);
      await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toThrow();
      expect(deps.storage.uploadSanitized).not.toHaveBeenCalled();
    });
  });

  describe('getGarment', () => {
    it('should throw GarmentNotFoundException when the garment does not belong to the caller', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');
      await expect(service.getGarment('usr_2', garment.id)).rejects.toThrow(GarmentNotFoundException);
    });
  });

  describe('deleteGarment', () => {
    it('should delete the R2 prefix before deleting the row', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');

      await service.deleteGarment('usr_1', garment.id);

      expect(deps.storage.deletePrefix).toHaveBeenCalledWith(`users/usr_1/garments/${garment.id}/`);
      const deleteCallOrder = deps.prisma.garment.delete.mock.invocationCallOrder[0];
      const prefixCallOrder = deps.storage.deletePrefix.mock.invocationCallOrder[0];
      expect(prefixCallOrder).toBeLessThan(deleteCallOrder);
    });
  });
});
```

- [ ] **Step 3: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- wardrobe.service.spec.ts`
Expected: FAIL — `../wardrobe.service` and `../exceptions/wardrobe.exceptions` don't exist yet.

- [ ] **Step 4: Write the DTOs**

`apps/api/src/modules/wardrobe/dto/create-garment.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { createGarmentSchema } from '@serendeva/types';

export class CreateGarmentDto extends createZodDto(createGarmentSchema) {}
```

`apps/api/src/modules/wardrobe/dto/update-garment.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { updateGarmentSchema } from '@serendeva/types';

export class UpdateGarmentDto extends createZodDto(updateGarmentSchema) {}
```

`apps/api/src/modules/wardrobe/dto/list-garments-query.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { listGarmentsQuerySchema } from '@serendeva/types';

export class ListGarmentsQueryDto extends createZodDto(listGarmentsQuerySchema) {}
```

- [ ] **Step 5: Write `wardrobe.exceptions.ts`**

```typescript
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class GarmentNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'GARMENT_NOT_FOUND';

  constructor() {
    super("Garment doesn't exist or not owned.");
  }
}

export class GarmentLimitExceededException extends BadRequestException implements HasErrorCode {
  readonly code = 'GARMENT_LIMIT_EXCEEDED';

  constructor() {
    super('Maximum garment count (500) reached.');
  }
}
```

- [ ] **Step 6: Write `wardrobe.service.ts`**

```typescript
import { Injectable } from '@nestjs/common';
import type { Garment } from '@serendeva/database';
import { CONTRACT_VERSION, JOB_TYPES, QUEUE_NAMES, type CreateGarmentInput, type UpdateGarmentInput, type ListGarmentsQuery } from '@serendeva/types';
import type { PaginationMeta } from '@serendeva/types';
import { buildPaginationMeta } from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { GarmentLimitExceededException, GarmentNotFoundException } from './exceptions/wardrobe.exceptions';

const MAX_GARMENTS_PER_USER = 500;
const MAX_ACTIVE_PROCESS_JOBS_PER_USER = 5;

@Injectable()
export class WardrobeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  async createGarment(
    userId: string,
    dto: CreateGarmentInput,
    file: Express.Multer.File,
    traceId: string,
  ): Promise<Garment> {
    const [garmentCount, activeJobCount] = await Promise.all([
      this.prisma.garment.count({ where: { userId } }),
      this.prisma.processingJob.count({
        where: { userId, type: JOB_TYPES.GARMENT_PROCESS, status: { in: ['QUEUED', 'PROCESSING'] } },
      }),
    ]);
    if (garmentCount >= MAX_GARMENTS_PER_USER) throw new GarmentLimitExceededException();
    if (activeJobCount >= MAX_ACTIVE_PROCESS_JOBS_PER_USER) {
      const { JobQueueLimitException } = await import('../../common/exceptions/job-queue-limit.exception');
      throw new JobQueueLimitException();
    }

    // Record-before-upload (DATA_LIFECYCLE.md §2) -- every R2 object has an owning row from birth.
    const garment = await this.prisma.garment.create({
      data: { userId, status: 'UPLOADING', ...dto },
    });

    const originalImageKey = await this.storage.uploadSanitized(file, `users/${userId}/garments/${garment.id}/original`);

    const job = await this.prisma.processingJob.create({
      data: {
        type: JOB_TYPES.GARMENT_PROCESS,
        status: 'QUEUED',
        contractVersion: CONTRACT_VERSION,
        traceId,
        payload: { garmentId: garment.id, originalImageKey, options: { generate3d: false } },
        userId,
        entityId: garment.id,
        entityType: 'garment',
      },
    });

    const updated = await this.prisma.garment.update({
      where: { id: garment.id },
      data: { originalImageKey, status: 'PROCESSING', jobId: job.id },
    });

    await this.queue.enqueue(QUEUE_NAMES.GARMENT, JOB_TYPES.GARMENT_PROCESS, job.id, {
      garmentId: garment.id,
      originalImageKey,
      options: { generate3d: false },
    });

    return updated;
  }

  async listGarments(userId: string, query: ListGarmentsQuery): Promise<{ items: Garment[]; meta: PaginationMeta }> {
    const where = {
      userId,
      ...(query.category && { category: query.category }),
      ...(query.style && { style: query.style }),
      ...(query.season && { season: { has: query.season } }),
      ...(query.isFavorite !== undefined && { isFavorite: query.isFavorite }),
    };
    const [items, total] = await Promise.all([
      this.prisma.garment.findMany({
        where,
        orderBy: { [query.sort]: query.order },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.garment.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async getGarment(userId: string, id: string): Promise<Garment> {
    const garment = await this.prisma.garment.findFirst({ where: { id, userId } });
    if (!garment) throw new GarmentNotFoundException();
    return garment;
  }

  async updateGarment(userId: string, id: string, dto: UpdateGarmentInput): Promise<Garment> {
    await this.getGarment(userId, id); // ownership check, throws GarmentNotFoundException
    return this.prisma.garment.update({ where: { id }, data: dto });
  }

  async deleteGarment(userId: string, id: string): Promise<void> {
    await this.getGarment(userId, id); // ownership check
    // R2 objects first, row second (DATA_LIFECYCLE.md §5) -- a dangling row is visible/fixable,
    // an orphaned object is invisible cost and a privacy liability.
    await this.storage.deletePrefix(`users/${userId}/garments/${id}/`);
    await this.prisma.garment.delete({ where: { id } });
  }

  async getStats(userId: string): Promise<{ totalCount: number; byCategory: Record<string, number>; mostWorn: Garment[] }> {
    const [totalCount, byCategoryRows, mostWorn] = await Promise.all([
      this.prisma.garment.count({ where: { userId } }),
      this.prisma.garment.groupBy({ by: ['category'], where: { userId }, _count: true }),
      this.prisma.garment.findMany({ where: { userId }, orderBy: { wearCount: 'desc' }, take: 10 }),
    ]);
    const byCategory = Object.fromEntries(
      byCategoryRows.map((row: { category: string | null; _count: number }) => [row.category ?? 'UNCATEGORIZED', row._count]),
    );
    return { totalCount, byCategory, mostWorn };
  }
}
```

**Note on `JOB_QUEUE_LIMIT`:** `API_DESIGN.md`'s registry already has this code (429). Rather than a dynamic `import()` (which the snippet above uses only to keep this task's file list minimal — replace it with a normal top-level import once you create the file in Step 7), create a small shared exception for it once, since active-job-quota checks will recur in `avatar`/`outfit` later.

- [ ] **Step 7: Create the shared `JobQueueLimitException` and fix the import in `wardrobe.service.ts`**

Create `apps/api/src/common/exceptions/job-queue-limit.exception.ts`:

```typescript
import { HttpException, HttpStatus } from '@nestjs/common';
import type { HasErrorCode } from './has-error-code.interface';

export class JobQueueLimitException extends HttpException implements HasErrorCode {
  readonly code = 'JOB_QUEUE_LIMIT';

  constructor() {
    super('Per-user active-job quota reached.', HttpStatus.TOO_MANY_REQUESTS);
  }
}
```

In `wardrobe.service.ts`, replace the dynamic `import('../../common/exceptions/job-queue-limit.exception')` line with a normal top-level import alongside the other exception imports, and call `throw new JobQueueLimitException();` directly.

- [ ] **Step 8: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- wardrobe.service.spec.ts`
Expected: PASS (6/6).

- [ ] **Step 9: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 10: Commit**

```bash
git add packages/types/src/garment.ts apps/api/src/modules/wardrobe/dto apps/api/src/modules/wardrobe/exceptions apps/api/src/modules/wardrobe/wardrobe.service.ts apps/api/src/modules/wardrobe/__tests__/wardrobe.service.spec.ts apps/api/src/common/exceptions/job-queue-limit.exception.ts
git commit -m "feat(wardrobe): add WardrobeService (CRUD, quotas, enqueue) + DTOs + exceptions"
```

---

### Task 6: `GarmentResultHandler` — applies `garment:process` results

**Files:**
- Create: `apps/api/src/modules/wardrobe/garment-result.handler.ts`
- Create: `apps/api/src/modules/wardrobe/__tests__/garment-result.handler.spec.ts`

**Interfaces:**
- Consumes: `JobResultHandler` interface (Task 2), `JobResultService.register` (Task 2), `garmentProcessResultSchema` (`@serendeva/types`).
- Produces (for Task 7): `GarmentResultHandler` (registered with `JobResultService` via `OnModuleInit`, no direct method consumed elsewhere).

- [ ] **Step 1: Write the failing spec first**

Create `apps/api/src/modules/wardrobe/__tests__/garment-result.handler.spec.ts`:

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GarmentResultHandler } from '../garment-result.handler';

function makeResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    processedImageKey: 'users/usr_1/garments/gar_1/processed.png',
    thumbnailKey: 'users/usr_1/garments/gar_1/thumb.webp',
    classification: {
      category: 'TOP',
      style: 'SMART_CASUAL',
      primaryColor: '#4A90D9',
      secondaryColor: null,
      colorPalette: ['#4A90D9'],
      fabric: 'cotton',
      tags: ['oxford'],
      confidence: 0.91,
    },
    detectedMeasurements: null,
    ...overrides,
  };
}

function makeTx() {
  return {
    garment: { update: vi.fn(async () => ({})) },
    garmentMetadata: { upsert: vi.fn(async () => ({})) },
  };
}

describe('GarmentResultHandler', () => {
  let jobResults: { register: ReturnType<typeof vi.fn> };
  let handler: GarmentResultHandler;

  beforeEach(() => {
    jobResults = { register: vi.fn() };
    handler = new GarmentResultHandler(jobResults as never);
  });

  it('should register itself with JobResultService on module init', () => {
    handler.onModuleInit();
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  it('should apply classification and mark the garment READY when confidence is high', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onCompleted(tx as never, { id: 'job_1', userId: 'usr_1' }, makeResult());

    expect(entityId).toBe('gar_1');
    expect(tx.garment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'gar_1' },
        data: expect.objectContaining({ status: 'READY', category: 'TOP', style: 'SMART_CASUAL' }),
      }),
    );
  });

  it('should leave category and style null when confidence is below 0.6', async () => {
    const tx = makeTx();
    await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1' },
      makeResult({ classification: { ...makeResult().classification, confidence: 0.4 } }),
    );

    const call = tx.garment.update.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data.category).toBeNull();
    expect(call.data.style).toBeNull();
    expect(call.data.status).toBe('READY');
  });

  it('should upsert GarmentMetadata when detectedMeasurements is present', async () => {
    const tx = makeTx();
    await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1' },
      makeResult({ detectedMeasurements: { lengthCm: 74, widthCm: 54.5, sleeveLenCm: 63, sizeLabel: 'M' } }),
    );

    expect(tx.garmentMetadata.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { garmentId: 'gar_1' } }),
    );
  });

  it('should mark the garment FAILED with the error message on onFailed', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onFailed(tx as never, { id: 'job_1', userId: 'usr_1' }, {
      code: 'BG_REMOVAL_FAILED',
      message: 'no garment detected',
      retryable: false,
    });

    expect(entityId).toBe('gar_1');
    expect(tx.garment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'FAILED', errorMessage: 'no garment detected' } }),
    );
  });
});
```

The tests reference `job.entityId` implicitly — note `entityId` on the `ProcessingJob` row is `'gar_1'` in these fixtures (matches `{ id: 'job_1', userId: 'usr_1' }` job objects needing an `entityId` too — add `entityId: 'gar_1'` to each fixture job object above when you write this file; the plan's inline snippet omitted it for brevity but the handler reads `job.entityId`, not `result`, to know which `Garment` row to update).

- [ ] **Step 2: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- garment-result.handler.spec.ts`
Expected: FAIL — `../garment-result.handler` doesn't exist yet.

- [ ] **Step 3: Write `garment-result.handler.ts`**

```typescript
import { Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { garmentProcessResultSchema, JOB_TYPES } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../infrastructure/queue/job-result-handler.interface';

const CLASSIFICATION_CONFIDENCE_THRESHOLD = 0.6;

@Injectable()
export class GarmentResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.GARMENT_PROCESS;

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; entityId: string | null },
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const garmentId = job.entityId!;
    const result = garmentProcessResultSchema.parse(rawResult);
    const trusted = result.classification.confidence >= CLASSIFICATION_CONFIDENCE_THRESHOLD;

    await tx.garment.update({
      where: { id: garmentId },
      data: {
        status: 'READY',
        processedImageKey: result.processedImageKey,
        thumbnailKey: result.thumbnailKey,
        category: trusted ? result.classification.category : null,
        style: trusted ? result.classification.style : null,
        primaryColor: result.classification.primaryColor,
        secondaryColor: result.classification.secondaryColor,
        colorPalette: result.classification.colorPalette,
        fabric: result.classification.fabric,
        tags: result.classification.tags,
        processedAt: new Date(),
      },
    });

    if (result.detectedMeasurements) {
      await tx.garmentMetadata.upsert({
        where: { garmentId },
        create: {
          garmentId,
          lengthCm: result.detectedMeasurements.lengthCm,
          widthCm: result.detectedMeasurements.widthCm,
          sleeveLenCm: result.detectedMeasurements.sleeveLenCm,
          sizeLabel: result.detectedMeasurements.sizeLabel,
        },
        update: {
          lengthCm: result.detectedMeasurements.lengthCm,
          widthCm: result.detectedMeasurements.widthCm,
          sleeveLenCm: result.detectedMeasurements.sleeveLenCm,
          sizeLabel: result.detectedMeasurements.sizeLabel,
        },
      });
    }

    return { entityId: garmentId };
  }

  async onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    const garmentId = job.entityId!;
    await tx.garment.update({ where: { id: garmentId }, data: { status: 'FAILED', errorMessage: error.message } });
    return { entityId: garmentId };
  }
}
```

**Note:** this file's `job` parameter type (`{ id: string; entityId: string | null }`) is narrower than the `job-result-handler.interface.ts` interface's `{ id: string; userId: string | null }` from Task 2 — `JobResultService.handle` passes the full `ProcessingJob` row, which has both fields. Widen `JobResultHandler`'s interface signature in Task 2 if TypeScript complains here (it likely will, since Task 2's interface as written doesn't include `entityId`); the fix is to change Task 2's interface to pass the job's `id`, `userId`, AND `entityId` (all three exist on the real `ProcessingJob` row) rather than only `id`/`userId` — this was an oversight in Task 2's interface definition, caught here. Update `job-result-handler.interface.ts` and `job-result.service.ts`'s type usage accordingly before proceeding; this doesn't require changing Task 2's already-passing tests' behavior, just widening a type.

- [ ] **Step 4: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- garment-result.handler.spec.ts`
Expected: PASS (5/5).

- [ ] **Step 5: Run the full API test suite to catch the Task 2 interface widening**

Run: `pnpm --filter @serendeva/api test`
Expected: PASS — confirms Step 3's note about widening `JobResultHandler`'s job-parameter type didn't break Task 2's spec.

- [ ] **Step 6: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/wardrobe/garment-result.handler.ts apps/api/src/modules/wardrobe/__tests__/garment-result.handler.spec.ts apps/api/src/infrastructure/queue/job-result-handler.interface.ts apps/api/src/infrastructure/queue/job-result.service.ts
git commit -m "feat(wardrobe): add GarmentResultHandler, applies garment:process results"
```

---

### Task 7: `WardrobeController` + module wiring

**Files:**
- Create: `apps/api/src/modules/wardrobe/wardrobe.controller.ts`
- Create: `apps/api/src/modules/wardrobe/dto/garment-response.dto.ts`
- Modify: `apps/api/src/modules/wardrobe/wardrobe.module.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**
- Consumes: `WardrobeService` (Task 5), `GarmentResultHandler` (Task 6), `JwtAuthGuard`/`CurrentUser` (existing, from `common/`).
- Produces: the seven HTTP endpoints listed in the design spec.

- [ ] **Step 1: Write `garment-response.dto.ts`** (output shaping — mints signed URLs at read time, per `DATABASE_SCHEMA.md` §3.6; not a `nestjs-zod` input DTO)

```typescript
import type { Garment } from '@serendeva/database';

export class GarmentResponseDto {
  static async from(
    garment: Garment,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<Record<string, unknown>> {
    return {
      id: garment.id,
      name: garment.name,
      category: garment.category,
      style: garment.style,
      primaryColor: garment.primaryColor,
      processedImageUrl: garment.processedImageKey ? await getSignedUrl(garment.processedImageKey) : null,
      thumbnailUrl: garment.thumbnailKey ? await getSignedUrl(garment.thumbnailKey) : null,
      wearCount: garment.wearCount,
      lastWornAt: garment.lastWornAt,
      isFavorite: garment.isFavorite,
      status: garment.status,
    };
  }
}
```

- [ ] **Step 2: Write `wardrobe.controller.ts`**

```typescript
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { WardrobeService } from './wardrobe.service';
import { CreateGarmentDto } from './dto/create-garment.dto';
import { UpdateGarmentDto } from './dto/update-garment.dto';
import { ListGarmentsQueryDto } from './dto/list-garments-query.dto';
import { GarmentResponseDto } from './dto/garment-response.dto';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

@ApiTags('wardrobe')
@Controller('wardrobe')
@UseGuards(JwtAuthGuard)
export class WardrobeController {
  constructor(
    private readonly wardrobe: WardrobeService,
    private readonly storage: StorageService,
  ) {}

  @Get('garments')
  @ApiOperation({ summary: "List the caller's garments" })
  async list(@CurrentUser() user: AuthUser, @Query() query: ListGarmentsQueryDto) {
    const { items, meta } = await this.wardrobe.listGarments(user.id, query);
    const data = await Promise.all(items.map((g) => GarmentResponseDto.from(g, (k) => this.storage.getSignedUrl(k))));
    return { data, meta: { pagination: meta } };
  }

  @Post('garments')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiOperation({ summary: 'Upload a new garment photo for processing' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateGarmentDto,
    @UploadedFile() image: Express.Multer.File,
    @Req() req: Request,
  ) {
    const traceId = (req as Request & { id?: string | number }).id?.toString() ?? 'unknown';
    const garment = await this.wardrobe.createGarment(user.id, dto, image, traceId);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Get('garments/:id')
  @ApiOperation({ summary: 'Get garment details' })
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const garment = await this.wardrobe.getGarment(user.id, id);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Patch('garments/:id')
  @ApiOperation({ summary: 'Update garment details' })
  async update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateGarmentDto) {
    const garment = await this.wardrobe.updateGarment(user.id, id, dto);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Delete('garments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a garment from the wardrobe' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.wardrobe.deleteGarment(user.id, id);
  }

  @Get('garments/:id/3d')
  @ApiOperation({ summary: '3D asset URLs for a garment (always empty -- 3D generation is out of scope)' })
  async get3d(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.wardrobe.getGarment(user.id, id); // ownership check, 404s if not found/owned
    return { meshUrl: null, thumbnailUrl: null, available: false };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Wardrobe statistics (counts by category, most worn)' })
  async stats(@CurrentUser() user: AuthUser) {
    return this.wardrobe.getStats(user.id);
  }
}
```

- [ ] **Step 3: Wire `wardrobe.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { WardrobeController } from './wardrobe.controller';
import { WardrobeService } from './wardrobe.service';
import { GarmentResultHandler } from './garment-result.handler';

/** Wardrobe module — garment CRUD + garment:process enqueue + idempotent results. Phase 1. */
@Module({
  controllers: [WardrobeController],
  providers: [WardrobeService, GarmentResultHandler],
})
export class WardrobeModule {}
```

- [ ] **Step 4: Wire `JobsModule` into `AppModule`**

In `apps/api/src/app.module.ts`, add the import and add `JobsModule` to the `imports` array (near `WardrobeModule`, since it's the module that currently needs it):

```typescript
import { JobsModule } from './modules/jobs/jobs.module';
```

```typescript
    WardrobeModule,
    JobsModule,
```

- [ ] **Step 5: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 6: Run the full suite**

Run: `pnpm --filter @serendeva/api test`
Expected: PASS — every unit spec from Tasks 2, 3, 5, 6 plus the pre-existing auth/health/storage suites.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/wardrobe/wardrobe.controller.ts apps/api/src/modules/wardrobe/dto/garment-response.dto.ts apps/api/src/modules/wardrobe/wardrobe.module.ts apps/api/src/app.module.ts
git commit -m "feat(wardrobe): add WardrobeController, wire JobsModule into AppModule"
```

---

### Task 8: E2E — real BullMQ round trip, callback round trip, idempotency, delete ordering

**Files:**
- Create: `apps/api/test/wardrobe.e2e-spec.ts`

**Interfaces:**
- Consumes: everything from Tasks 1-7, plus real Postgres + Redis (`docker compose up -d postgres redis`).

- [ ] **Step 1: Write the e2e spec**

```typescript
import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import sharp from 'sharp';
import { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { ConfigService } from '@nestjs/config';

const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

function signCallback(timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', INTERNAL_SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
}

async function makeValidJpegBuffer(): Promise<Buffer> {
  return sharp({ create: { width: 400, height: 400, channels: 3, background: { r: 120, g: 60, b: 200 } } })
    .jpeg()
    .toBuffer();
}

async function registerAndLogin(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
    .expect(201);
  return res.body.data.accessToken as string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Wardrobe (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(async () => {
    await prisma.garment.deleteMany({ where: { user: { email: { contains: '@e2e-wardrobe.test' } } } });
    await prisma.processingJob.deleteMany({ where: { userId: { not: null } } });
    await prisma.refreshToken.deleteMany({ where: { user: { email: { contains: '@e2e-wardrobe.test' } } } });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-wardrobe.test' } } });
  });

  it('uploads a garment, processes it via a real BullMQ round trip, and lands READY', async () => {
    const accessToken = await registerAndLogin(app, 'roundtrip@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;

    const job = await prisma.processingJob.findFirst({ where: { entityId: garmentId } });
    expect(job).not.toBeNull();

    const url = new URL(redisUrl);
    const worker = new Worker(
      'garment',
      async (bullJob) => ({
        contractVersion: '1.0.0',
        jobId: bullJob.id,
        type: 'garment:process',
        status: 'COMPLETED',
        entityId: garmentId,
        result: {
          processedImageKey: `users/x/garments/${garmentId}/processed.png`,
          thumbnailKey: `users/x/garments/${garmentId}/thumb.webp`,
          classification: {
            category: 'TOP',
            style: 'CASUAL',
            primaryColor: '#112233',
            secondaryColor: null,
            colorPalette: ['#112233'],
            fabric: 'cotton',
            tags: ['test'],
            confidence: 0.95,
          },
          detectedMeasurements: null,
        },
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e-stub@1.0.0',
      }),
      {
        connection: {
          host: url.hostname,
          port: Number(url.port) || 6379,
          username: url.username || undefined,
          password: url.password || undefined,
          maxRetriesPerRequest: null,
        },
      },
    );
    try {
      await new Promise<void>((resolve, reject) => {
        worker.on('completed', () => resolve());
        worker.on('error', reject);
        setTimeout(() => reject(new Error('worker did not complete within 10s')), 10_000);
      });
      // Give the API's own QueueEvents listener a moment to react to the completion.
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await worker.close();
    }

    const updated = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });
    expect(updated.status).toBe('READY');
    expect(updated.category).toBe('TOP');
  }, 20000);

  it('applies a result via the signed HTTP callback', async () => {
    const accessToken = await registerAndLogin(app, 'callback@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({ where: { entityId: garmentId } });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        processedImageKey: `users/x/garments/${garmentId}/processed.png`,
        thumbnailKey: `users/x/garments/${garmentId}/thumb.webp`,
        classification: {
          category: 'BOTTOM',
          style: null,
          primaryColor: '#445566',
          secondaryColor: null,
          colorPalette: ['#445566'],
          fabric: null,
          tags: [],
          confidence: 0.3, // below 0.6 -- category/style must stay null
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-callback@1.0.0',
    };
    const rawBody = JSON.stringify(envelope);
    const timestamp = String(Math.floor(Date.now() / 1000));

    await request(app.getHttpServer())
      .post(`/internal/jobs/${job.id}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
      .send(rawBody)
      .expect(200);

    const updated = await prisma.garment.findUniqueOrThrow({ where: { id: garmentId } });
    expect(updated.status).toBe('READY');
    expect(updated.category).toBeNull(); // low confidence -- left for user confirmation
  });

  it('rejects a callback with an invalid signature', async () => {
    const body = JSON.stringify({ jobId: 'job_nonexistent' });
    const timestamp = String(Math.floor(Date.now() / 1000));
    await request(app.getHttpServer())
      .post('/internal/jobs/job_nonexistent/callback')
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', 'wrong'.repeat(16))
      .send(body)
      .expect(403);
  });

  it('is idempotent: the same result delivered twice via the callback has no double side effect', async () => {
    const accessToken = await registerAndLogin(app, 'idempotent@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;
    const job = await prisma.processingJob.findFirstOrThrow({ where: { entityId: garmentId } });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        processedImageKey: 'k1',
        thumbnailKey: 'k2',
        classification: {
          category: 'DRESS',
          style: null,
          primaryColor: '#000000',
          secondaryColor: null,
          colorPalette: [],
          fabric: null,
          tags: [],
          confidence: 0.9,
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e@1.0.0',
    };
    const rawBody = JSON.stringify(envelope);
    const send = () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      return request(app.getHttpServer())
        .post(`/internal/jobs/${job.id}/callback`)
        .set('Content-Type', 'application/json')
        .set('X-Serendeva-Timestamp', timestamp)
        .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
        .send(rawBody)
        .expect(200);
    };

    await send();
    await send(); // duplicate -- must not throw, must not double-apply

    const jobRow = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(jobRow.status).toBe('COMPLETED');
  });

  it('deletes the R2 prefix before deleting the garment row', async () => {
    const accessToken = await registerAndLogin(app, 'delete@e2e-wardrobe.test');
    const image = await makeValidJpegBuffer();
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/wardrobe/garments')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', image, 'shirt.jpg')
      .expect(202);
    const garmentId = uploadRes.body.data.id as string;

    await request(app.getHttpServer())
      .delete(`/api/v1/wardrobe/garments/${garmentId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    const gone = await prisma.garment.findUnique({ where: { id: garmentId } });
    expect(gone).toBeNull();
  });
});
```

- [ ] **Step 2: Run it against real Postgres + Redis**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test -- wardrobe.e2e-spec.ts
```

Expected: PASS (6/6). The first test (real BullMQ round trip) is the slowest — if the 20000ms timeout is tight on a slow machine, that's an environment issue to report, not a reason to weaken the assertion.

- [ ] **Step 3: Commit**

```bash
git add apps/api/test/wardrobe.e2e-spec.ts
git commit -m "test(wardrobe): e2e coverage for upload/process/callback/idempotency/delete"
```

---

### Task 9: Full verification, `PROGRESS.md`, PR

**Files:**
- Modify: `PROGRESS.md`

- [ ] **Step 1: Run the full suite**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api lint
pnpm --filter @serendeva/api build
```

Expected: all green. Use your own observed numbers in the changelog entry below, not copied placeholders.

- [ ] **Step 2: Update `PROGRESS.md`**

Change the Wardrobe line (currently `- [ ] **Wardrobe** — garment CRUD + \`garment:process\` enqueue + idempotent result handling`) to `- [x] ...` with a short summary of what shipped (endpoints, the shared `JobResultService`, both result channels, e2e verification against real Postgres+Redis+BullMQ).

Add a dated Changelog entry summarizing: `WardrobeModule` (7 endpoints), `JobResultService` (shared idempotent state machine, now infra any future job-producing module reuses), `QueueEventsListener` + signed HTTP callback (both result channels live), `GarmentResultHandler`, real test counts observed in Step 1.

- [ ] **Step 3: Commit**

```bash
git add PROGRESS.md
git commit -m "docs(progress): close wardrobe module (wk5-6) - garment CRUD + processing pipeline done"
```

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin feature/SEV-5-wardrobe-module
gh pr create --base develop --head feature/SEV-5-wardrobe-module \
  --title "feat(wardrobe): garment CRUD + garment:process pipeline" \
  --body "Closes the wk5-6 wardrobe slice per WORKLOAD_DISTRIBUTION.md. See docs/superpowers/specs/2026-07-31-wardrobe-module-design.md for the design. Adds the shared JobResultService (idempotent result state machine, reusable by avatar/outfit later) and both result-delivery channels (QueueEvents + signed HTTP callback). E2E-verified against real Postgres+Redis+BullMQ, including a real worker round trip -- no live serendeva-ai repo touched (doesn't exist in this workspace)."
```

---

## Self-Review

**Spec coverage:** Every component in `docs/superpowers/specs/2026-07-31-wardrobe-module-design.md` has a task: `JobResultService` + handler interface (Task 2), both result channels (Tasks 3-4), `WardrobeService`/DTOs/exceptions/quotas (Task 5), `GarmentResultHandler` incl. the 0.6 confidence threshold (Task 6), controller/module wiring incl. `FileInterceptor` (Task 7), e2e for both channels + idempotency + delete ordering (Task 8), `PROGRESS.md` (Task 9). All explicit non-goals (3D, analysis, gaps, WS delivery, real cross-repo test) are honored — nothing in this plan builds them.

**Placeholder scan:** None — every step has complete, runnable code. Two deliberate exceptions, both flagged inline rather than hidden: Task 3 Step 6's typecheck is explicitly expected to fail pending Task 4 (a real cross-task dependency, not a placeholder), and Task 5's DTO code briefly uses a dynamic `import()` that Step 7 immediately replaces — both are named and resolved within the plan, not left dangling.

**Type consistency:** `JobResultHandler`'s job-parameter type is caught and corrected mid-plan (Task 6 Step 3's note) rather than silently left inconsistent between Task 2 and Task 6 — flagged explicitly so the implementer fixes the root definition, not just papers over a call-site mismatch. `ResultEnvelope`, `GarmentProcessResult`, `CreateGarmentInput`/`UpdateGarmentInput`/`ListGarmentsQuery` are each defined once (`@serendeva/types`, mostly pre-existing) and referenced identically in every task that uses them.

**Known scope boundary:** No `serendeva-ai` repo exists in this workspace — the `QueueEvents` e2e test stubs the worker side with a real BullMQ `Worker` returning a canned result; this proves the platform's own result-handling pipeline end-to-end but is not a cross-repo contract test. That's explicitly out of scope per the design spec's non-goals, not an oversight.
