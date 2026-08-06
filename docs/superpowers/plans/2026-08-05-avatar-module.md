# Avatar Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Avatar module — create/regenerate (photo-based or `BodyMetrics`-based), status, delete, and the `avatar:generate` async pipeline with idempotent result handling — per `docs/superpowers/specs/2026-08-04-avatar-module-design.md` (approved, committed `0272d10`).

**Architecture:** Mirrors the `wardrobe` module exactly (`apps/api/src/modules/wardrobe/*`): a thin controller, a service owning Prisma/Storage/Queue orchestration, and a `JobResultHandler` implementation that self-registers with the already-built shared `JobResultService` state machine. No new shared infra — reuses `JobResultService`, `QueueService`, `StorageService`, `JwtAuthGuard` as-is.

**Tech Stack:** NestJS, Prisma (`@serendeva/database`), Zod (`@serendeva/types`), BullMQ, Vitest + Supertest (e2e), `nestjs-zod`.

## Global Constraints

- TypeScript `strict`, no `any`, no non-null `!` (`CLAUDE.md`).
- Controllers are thin — no direct Prisma calls, no business logic (`controller → service → repository`).
- Every uploaded image goes through `StorageService.uploadSanitized` (magic-byte check + `sharp` re-encode) — no exceptions, including transient body photos.
- Body photos are transient — only ever written under `tmp/body-photos/{userId}/{jobId}/`, never a permanent key, never a schema column (`DATA_LIFECYCLE.md` §1).
- R2 object keys stored in DB, never URLs — signed URLs minted in response DTOs only.
- Standard response envelope: success `{ success: true, data, meta? }` — `TransformInterceptor` wraps controller return values automatically; controllers return raw data, not the envelope.
- Every new endpoint: Swagger decorators, `@UseGuards(JwtAuthGuard)`.
- Conventional Commits; branch `feature/SEV-8-avatar-module` off `develop`; PR ≤ 400 changed lines.

**Branch note:** a local branch `feature/SEV-6-avatar-module` already exists but predates the current `develop` tip (missing the whole contract-JSON-schema pipeline and this plan's own spec file) — it's stale/abandoned, not a work-in-progress to build on. This plan uses `SEV-8` (next unused number — `SEV-7` was the contract-schema work) instead of touching that branch. Leave the stale branch alone; flag it to the team for manual cleanup.

---

## Task 1: Create branch + add `AVATAR_NOT_FOUND` error code to the registry doc

**Files:**
- Modify: `AGENTS/API_DESIGN.md` (error code table, ~L677-678)

**Interfaces:**
- Produces: the `AVATAR_NOT_FOUND` (404) error code, which Task 3's `AvatarNotFoundException` implements.

- [ ] **Step 1: Create the branch**

```bash
git checkout develop
git pull
git checkout -b feature/SEV-8-avatar-module
```

- [ ] **Step 2: Add the new error code row**

In `AGENTS/API_DESIGN.md`, find:

```
| `AVATAR_NOT_READY` | 409 | Avatar still processing |
| `AVATAR_GENERATION_FAILED` | 500 | Avatar generation error |
```

Change to:

```
| `AVATAR_NOT_FOUND` | 404 | Avatar doesn't exist |
| `AVATAR_NOT_READY` | 409 | Avatar still processing |
| `AVATAR_GENERATION_FAILED` | 500 | Avatar generation error |
```

- [ ] **Step 3: Commit**

```bash
git add AGENTS/API_DESIGN.md
git commit -m "docs(api-design): add AVATAR_NOT_FOUND error code"
```

---

## Task 2: `avatar.exceptions.ts`

**Files:**
- Create: `apps/api/src/modules/avatar/exceptions/avatar.exceptions.ts`

**Interfaces:**
- Consumes: `HasErrorCode` from `apps/api/src/common/exceptions/has-error-code.interface.ts` (`{ readonly code: string }`).
- Produces: `AvatarNotFoundException` (404, code `AVATAR_NOT_FOUND`), `AvatarGenerationInProgressException` (409, code `AVATAR_NOT_READY`) — both consumed by Task 5 (`AvatarService`).

- [ ] **Step 1: Write the file**

```typescript
import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class AvatarNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'AVATAR_NOT_FOUND';

  constructor() {
    super("Avatar doesn't exist.");
  }
}

export class AvatarGenerationInProgressException extends HttpException implements HasErrorCode {
  readonly code = 'AVATAR_NOT_READY';

  constructor() {
    super('Avatar still processing.', HttpStatus.CONFLICT);
  }
}
```

There is no unit test file for this task — `wardrobe.exceptions.ts` has none either (they're thin data classes; behavior is covered by the e2e status-code assertions in Task 8).

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck --filter=@serendeva/api`
Expected: no new errors (file isn't imported anywhere yet, but must compile standalone).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/avatar/exceptions/avatar.exceptions.ts
git commit -m "feat(avatar): add AvatarNotFoundException and AvatarGenerationInProgressException"
```

---

## Task 3: `AvatarResponseDto`

**Files:**
- Create: `apps/api/src/modules/avatar/dto/avatar-response.dto.ts`
- Test: `apps/api/src/modules/avatar/__tests__/avatar-response.dto.spec.ts`

**Interfaces:**
- Consumes: `Avatar` type from `@serendeva/database` (fields: `id`, `userId`, `status`, `meshKey`, `thumbnailKey`, `polyCount`, `fileSize`, `jobId`, `errorMessage`, `processedAt`, `createdAt`, `updatedAt`).
- Produces: `AvatarResponseDto.from(avatar: Avatar, getSignedUrl: (key: string) => Promise<string>): Promise<Record<string, unknown>>` — consumed by Task 6 (`AvatarController`).

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, it, vi } from 'vitest';
import { AvatarResponseDto } from '../dto/avatar-response.dto';

function makeAvatar(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'avt_1',
    userId: 'usr_1',
    status: 'READY',
    meshKey: 'users/usr_1/avatar/avt_1/model.glb',
    thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
    polyCount: 15000,
    fileSize: 2400000,
    jobId: 'job_1',
    errorMessage: null,
    processedAt: new Date('2026-08-01T00:00:00.000Z'),
    createdAt: new Date('2026-07-31T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    ...overrides,
  } as never;
}

describe('AvatarResponseDto', () => {
  it('signs meshKey/thumbnailKey into URLs and never leaks raw keys', async () => {
    const getSignedUrl = vi.fn(async (key: string) => `https://signed.example/${key}`);
    const dto = await AvatarResponseDto.from(makeAvatar(), getSignedUrl);

    expect(dto).toEqual({
      id: 'avt_1',
      status: 'READY',
      meshUrl: 'https://signed.example/users/usr_1/avatar/avt_1/model.glb',
      thumbnailUrl: 'https://signed.example/users/usr_1/avatar/avt_1/thumb.webp',
      polyCount: 15000,
      processedAt: new Date('2026-08-01T00:00:00.000Z'),
    });
    expect(dto.meshKey).toBeUndefined();
    expect(dto.jobId).toBeUndefined();
    expect(dto.errorMessage).toBeUndefined();
  });

  it('returns null URLs when the avatar has no generated assets yet', async () => {
    const getSignedUrl = vi.fn(async (key: string) => `https://signed.example/${key}`);
    const dto = await AvatarResponseDto.from(
      makeAvatar({ status: 'GENERATING', meshKey: null, thumbnailKey: null, polyCount: null, processedAt: null }),
      getSignedUrl,
    );

    expect(dto.meshUrl).toBeNull();
    expect(dto.thumbnailUrl).toBeNull();
    expect(getSignedUrl).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test --filter=@serendeva/api -- avatar-response.dto.spec.ts`
Expected: FAIL — `Cannot find module '../dto/avatar-response.dto'`

- [ ] **Step 3: Write the implementation**

```typescript
import type { Avatar } from '@serendeva/database';

/** Output shaping for `Avatar` rows -- mints signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6); never persists a URL. */
export class AvatarResponseDto {
  static async from(
    avatar: Avatar,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<Record<string, unknown>> {
    return {
      id: avatar.id,
      status: avatar.status,
      meshUrl: avatar.meshKey ? await getSignedUrl(avatar.meshKey) : null,
      thumbnailUrl: avatar.thumbnailKey ? await getSignedUrl(avatar.thumbnailKey) : null,
      polyCount: avatar.polyCount,
      processedAt: avatar.processedAt,
    };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test --filter=@serendeva/api -- avatar-response.dto.spec.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/avatar/dto/avatar-response.dto.ts apps/api/src/modules/avatar/__tests__/avatar-response.dto.spec.ts
git commit -m "feat(avatar): add AvatarResponseDto"
```

---

## Task 4: `AvatarResultHandler` (`avatar:generate`)

**Files:**
- Create: `apps/api/src/modules/avatar/avatar-result.handler.ts`
- Test: `apps/api/src/modules/avatar/__tests__/avatar-result.handler.spec.ts`

**Interfaces:**
- Consumes: `JobResultHandler` interface (`apps/api/src/infrastructure/queue/job-result-handler.interface.ts`) — `onCompleted(tx, job, result): Promise<{ entityId: string }>`, `onFailed(tx, job, error): Promise<{ entityId: string }>`. `JobResultService.register(handler)` (`apps/api/src/infrastructure/queue/job-result.service.ts`). `avatarGenerateResultSchema` from `@serendeva/types` (fields: `meshKey: string`, `thumbnailKey: string`, `polyCount: number`, `fileSizeBytes: number`, `photosDeleted: boolean`).
- Produces: `AvatarResultHandler` class, registered under `JOB_TYPES.AVATAR_GENERATE` (`'avatar:generate'`) — consumed by Task 7 (`AvatarModule` providers).

- [ ] **Step 1: Write the failing test**

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarResultHandler } from '../avatar-result.handler';

function makeResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    meshKey: 'users/usr_1/avatar/avt_1/model.glb',
    thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
    polyCount: 15000,
    fileSizeBytes: 2400000,
    photosDeleted: true,
    ...overrides,
  };
}

function makeTx() {
  return {
    avatar: {
      update: vi.fn(async (_args: { where: { id: string }; data: Record<string, unknown> }) => ({})),
    },
  };
}

describe('AvatarResultHandler', () => {
  let jobResults: { register: ReturnType<typeof vi.fn> };
  let handler: AvatarResultHandler;

  beforeEach(() => {
    jobResults = { register: vi.fn() };
    handler = new AvatarResultHandler(jobResults as never);
  });

  it('should register itself with JobResultService on module init', () => {
    handler.onModuleInit();
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  it('should apply the result and mark the avatar READY on completion', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'avt_1' },
      makeResult(),
    );

    expect(entityId).toBe('avt_1');
    expect(tx.avatar.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'avt_1' },
        data: expect.objectContaining({
          status: 'READY',
          meshKey: 'users/usr_1/avatar/avt_1/model.glb',
          thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
          polyCount: 15000,
          fileSize: 2400000,
        }),
      }),
    );
  });

  it('should mark the avatar FAILED with the error message on onFailed', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onFailed(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'avt_1' },
      { code: 'MESH_GENERATION_FAILED', message: 'no person detected', retryable: false },
    );

    expect(entityId).toBe('avt_1');
    expect(tx.avatar.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'FAILED', errorMessage: 'no person detected' } }),
    );
  });

  it('should throw if the ProcessingJob has no entityId', async () => {
    const tx = makeTx();
    await expect(
      handler.onCompleted(tx as never, { id: 'job_1', userId: 'usr_1', entityId: null }, makeResult()),
    ).rejects.toThrow('missing entityId');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test --filter=@serendeva/api -- avatar-result.handler.spec.ts`
Expected: FAIL — `Cannot find module '../avatar-result.handler'`

- [ ] **Step 3: Write the implementation**

```typescript
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { avatarGenerateResultSchema, JOB_TYPES } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../infrastructure/queue/job-result-handler.interface';

@Injectable()
export class AvatarResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.AVATAR_GENERATE;
  private readonly logger = new Logger(AvatarResultHandler.name);

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const avatarId = this.requireEntityId(job);
    const result = avatarGenerateResultSchema.parse(rawResult);

    // photosDeleted has no schema column to persist to (DATA_LIFECYCLE.md §1 -- no body-photo
    // reference may ever live on Avatar) -- it's the worker's deletion attestation, logged as
    // the audit trail rather than dropped silently.
    if (!result.photosDeleted) {
      this.logger.warn(`avatar:generate job ${job.id} did not attest photosDeleted`);
    }

    await tx.avatar.update({
      where: { id: avatarId },
      data: {
        status: 'READY',
        meshKey: result.meshKey,
        thumbnailKey: result.thumbnailKey,
        polyCount: result.polyCount,
        fileSize: result.fileSizeBytes,
        processedAt: new Date(),
      },
    });

    return { entityId: avatarId };
  }

  async onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    const avatarId = this.requireEntityId(job);
    await tx.avatar.update({
      where: { id: avatarId },
      data: { status: 'FAILED', errorMessage: error.message },
    });
    return { entityId: avatarId };
  }

  // Mirrors GarmentResultHandler.requireEntityId -- an avatar:generate ProcessingJob row
  // always carries entityId (AvatarService.createOrRegenerate sets it at enqueue time); a
  // null here means a data-integrity bug upstream, not a case to silently tolerate.
  private requireEntityId(job: { id: string; entityId: string | null }): string {
    if (!job.entityId) {
      throw new Error(`ProcessingJob ${job.id} (avatar:generate) is missing entityId`);
    }
    return job.entityId;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test --filter=@serendeva/api -- avatar-result.handler.spec.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/avatar/avatar-result.handler.ts apps/api/src/modules/avatar/__tests__/avatar-result.handler.spec.ts
git commit -m "feat(avatar): add AvatarResultHandler for avatar:generate"
```

---

## Task 5: `AvatarService`

**Files:**
- Create: `apps/api/src/modules/avatar/avatar.service.ts`
- Test: `apps/api/src/modules/avatar/__tests__/avatar.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`apps/api/src/infrastructure/database/prisma.service.ts`) — `prisma.avatar.findUnique/upsert/update`, `prisma.bodyMetrics.findUnique`, `prisma.user.findUnique`, `prisma.processingJob.create/update`. `StorageService.uploadSanitized(file: Express.Multer.File, keyPrefix: string): Promise<string>` and `StorageService.deletePrefix(prefix: string): Promise<void>` (`apps/api/src/infrastructure/storage/storage.service.ts`). `QueueService.enqueue<T>(queue: QueueName, jobType: JobType, jobId: string, data: T): Promise<void>` (`apps/api/src/infrastructure/queue/queue.service.ts`). `CONTRACT_VERSION`, `JOB_TYPES.AVATAR_GENERATE`, `QUEUE_NAMES.AVATAR`, `AvatarGenerateData` type from `@serendeva/types`. `AvatarNotFoundException`, `AvatarGenerationInProgressException` from Task 2.
- Produces: `AvatarService` with `createOrRegenerate(userId, files, traceId): Promise<Avatar>`, `getAvatar(userId): Promise<Avatar>`, `deleteAvatar(userId): Promise<void>` — consumed by Task 6 (`AvatarController`).

- [ ] **Step 1: Write the failing tests**

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AvatarService } from '../avatar.service';
import { AvatarGenerationInProgressException, AvatarNotFoundException } from '../exceptions/avatar.exceptions';

function makeFile(name: string): Express.Multer.File {
  return { originalname: name, buffer: Buffer.from('x') } as Express.Multer.File;
}

function makePrisma() {
  // A tiny stateful fake, not a one-shot stub -- createOrRegenerate calls upsert once and
  // update once per request (jobId, then possibly FAILED in the catch path), and each call
  // must see the *previous* call's result merged in, exactly like real Prisma. A stub that
  // returns only the fields passed to the current call would silently drop `status` on the
  // second write and break any assertion against the method's return value.
  const store = new Map<string, Record<string, unknown>>();
  return {
    avatar: {
      findUnique: vi.fn(),
      upsert: vi.fn(
        async (args: {
          where: { userId: string };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const existing = [...store.values()].find((a) => a.userId === args.where.userId);
          const row = existing
            ? { ...existing, ...args.update }
            : {
                id: 'avt_1',
                userId: args.where.userId,
                meshKey: null,
                thumbnailKey: null,
                polyCount: null,
                fileSize: null,
                jobId: null,
                errorMessage: null,
                processedAt: null,
                ...args.create,
              };
          store.set(row.id as string, row);
          return row;
        },
      ),
      update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const existing = store.get(args.where.id) ?? { id: args.where.id };
        const row = { ...existing, ...args.data };
        store.set(args.where.id, row);
        return row;
      }),
      delete: vi.fn(async (args: { where: { id: string } }) => {
        store.delete(args.where.id);
        return {};
      }),
    },
    bodyMetrics: { findUnique: vi.fn() },
    user: { findUnique: vi.fn(async () => ({ skinTone: '#8D5524' })) },
    processingJob: {
      create: vi.fn(async () => ({ id: 'job_1' })),
      update: vi.fn(async () => ({})),
    },
  };
}

function makeStorage() {
  return {
    uploadSanitized: vi.fn(async (_file: Express.Multer.File, keyPrefix: string) => `${keyPrefix}.jpg`),
    deletePrefix: vi.fn(async () => {}),
    getSignedUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
  };
}

function makeQueue() {
  return { enqueue: vi.fn(async () => {}) };
}

describe('AvatarService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let storage: ReturnType<typeof makeStorage>;
  let queue: ReturnType<typeof makeQueue>;
  let service: AvatarService;

  beforeEach(() => {
    prisma = makePrisma();
    storage = makeStorage();
    queue = makeQueue();
    service = new AvatarService(prisma as never, storage as never, queue as never);
  });

  it('creates an avatar from an uploaded front photo', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    expect(storage.uploadSanitized).toHaveBeenCalledWith(
      expect.objectContaining({ originalname: 'front.jpg' }),
      'tmp/body-photos/usr_1/job_1/front',
    );
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      expect.objectContaining({
        avatarId: 'avt_1',
        measurements: {},
        skinTone: '#8D5524',
        bodyPhotoKeys: ['tmp/body-photos/usr_1/job_1/front.jpg'],
      }),
    );
  });

  it('creates an avatar from existing BodyMetrics with no photos', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue({
      height: 175.5,
      chest: 96.2,
      waist: 82.1,
      hips: 98,
      shoulderWidth: 45.3,
      armLength: 62,
      inseam: 79.5,
      neckCirc: 38,
      weight: 70,
      footLength: null,
      footWidth: null,
    });

    await service.createOrRegenerate('usr_1', { frontPhoto: undefined, sidePhoto: undefined }, 'trace_1');

    expect(storage.uploadSanitized).not.toHaveBeenCalled();
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      expect.objectContaining({
        measurements: {
          heightCm: 175.5,
          chestCm: 96.2,
          waistCm: 82.1,
          hipsCm: 98,
          shoulderWidthCm: 45.3,
          armLengthCm: 62,
          inseamCm: 79.5,
          neckCircCm: 38,
        },
        bodyPhotoKeys: null,
      }),
    );
  });

  it('rejects when neither a photo nor existing BodyMetrics is available', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await expect(
      service.createOrRegenerate('usr_1', { frontPhoto: undefined, sidePhoto: undefined }, 'trace_1'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.avatar.upsert).not.toHaveBeenCalled();
  });

  it('rejects regeneration while an avatar is already GENERATING', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', status: 'GENERATING' });

    await expect(
      service.createOrRegenerate('usr_1', { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined }, 'trace_1'),
    ).rejects.toThrow(AvatarGenerationInProgressException);
  });

  it('marks the avatar FAILED and rethrows if upload fails mid-sequence', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    storage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));

    await expect(
      service.createOrRegenerate('usr_1', { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined }, 'trace_1'),
    ).rejects.toThrow('R2 unreachable');

    expect(prisma.avatar.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('returns the avatar row on getAvatar', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', userId: 'usr_1', status: 'READY' });
    const avatar = await service.getAvatar('usr_1');
    expect(avatar.id).toBe('avt_1');
  });

  it('throws AvatarNotFoundException when no avatar exists', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    await expect(service.getAvatar('usr_1')).rejects.toThrow(AvatarNotFoundException);
  });

  it('deletes the R2 prefix before deleting the row', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', userId: 'usr_1', status: 'READY' });

    await service.deleteAvatar('usr_1');

    expect(storage.deletePrefix).toHaveBeenCalledWith('users/usr_1/avatar/avt_1/');
    expect(prisma.avatar.delete).toHaveBeenCalledWith({ where: { id: 'avt_1' } });
  });

  it('allows regeneration once the previous attempt is READY or FAILED', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', status: 'READY' });
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    expect(queue.enqueue).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test --filter=@serendeva/api -- avatar.service.spec.ts`
Expected: FAIL — `Cannot find module '../avatar.service'`

- [ ] **Step 3: Write the implementation**

```typescript
import { BadRequestException, Injectable } from '@nestjs/common';
import type { Avatar, BodyMetrics } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type AvatarGenerateData,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import {
  AvatarGenerationInProgressException,
  AvatarNotFoundException,
} from './exceptions/avatar.exceptions';

interface AvatarPhotos {
  frontPhoto?: Express.Multer.File;
  sidePhoto?: Express.Multer.File;
}

@Injectable()
export class AvatarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  async createOrRegenerate(userId: string, photos: AvatarPhotos, traceId: string): Promise<Avatar> {
    const existing = await this.prisma.avatar.findUnique({ where: { userId } });
    if (existing?.status === 'GENERATING') {
      throw new AvatarGenerationInProgressException();
    }

    const bodyMetrics = await this.prisma.bodyMetrics.findUnique({ where: { userId } });
    if (!photos.frontPhoto && !bodyMetrics) {
      throw new BadRequestException(
        'frontPhoto is required when no existing body metrics are on file',
      );
    }

    // Record-before-upload (DATA_LIFECYCLE.md §2) -- upsert so first-generation (create) and
    // regenerate (update the unique-per-user row) share one code path.
    const avatar = await this.prisma.avatar.upsert({
      where: { userId },
      create: { userId, status: 'GENERATING' },
      update: { status: 'GENERATING', errorMessage: null },
    });

    // Created before any upload -- the transient body-photo R2 key scheme is keyed by jobId,
    // not avatarId (CONTRACTS_AND_EVENTS.md §6), so the job must exist first. payload starts
    // empty and is overwritten below in the same request, mirroring wardrobe's
    // originalImageKey placeholder pattern.
    const job = await this.prisma.processingJob.create({
      data: {
        type: JOB_TYPES.AVATAR_GENERATE,
        status: 'QUEUED',
        contractVersion: CONTRACT_VERSION,
        traceId,
        payload: {},
        userId,
        entityId: avatar.id,
        entityType: 'avatar',
      },
    });

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { skinTone: true },
      });

      const bodyPhotoKeys: string[] = [];
      if (photos.frontPhoto) {
        bodyPhotoKeys.push(
          await this.storage.uploadSanitized(
            photos.frontPhoto,
            `tmp/body-photos/${userId}/${job.id}/front`,
          ),
        );
      }
      if (photos.sidePhoto) {
        bodyPhotoKeys.push(
          await this.storage.uploadSanitized(
            photos.sidePhoto,
            `tmp/body-photos/${userId}/${job.id}/side`,
          ),
        );
      }

      const payload: AvatarGenerateData = {
        avatarId: avatar.id,
        measurements: bodyMetrics ? this.mapMeasurements(bodyMetrics) : {},
        skinTone: user?.skinTone ?? null,
        bodyPhotoKeys: bodyPhotoKeys.length > 0 ? bodyPhotoKeys : null,
      };

      await this.prisma.processingJob.update({ where: { id: job.id }, data: { payload } });
      const updated = await this.prisma.avatar.update({
        where: { id: avatar.id },
        data: { jobId: job.id },
      });

      await this.queue.enqueue(QUEUE_NAMES.AVATAR, JOB_TYPES.AVATAR_GENERATE, job.id, payload);

      return updated;
    } catch (err) {
      // DATA_LIFECYCLE.md §2 step 6 -- on any failure mid-sequence, mark FAILED so the row is
      // visible/retryable rather than stuck at GENERATING forever.
      await this.prisma.avatar.update({
        where: { id: avatar.id },
        data: {
          status: 'FAILED',
          errorMessage: 'Avatar generation failed. Please try again.',
        },
      });
      throw err;
    }
  }

  async getAvatar(userId: string): Promise<Avatar> {
    const avatar = await this.prisma.avatar.findUnique({ where: { userId } });
    if (!avatar) throw new AvatarNotFoundException();
    return avatar;
  }

  async deleteAvatar(userId: string): Promise<void> {
    const avatar = await this.getAvatar(userId); // ownership + existence check
    // R2 objects first, row second (DATA_LIFECYCLE.md §5).
    await this.storage.deletePrefix(`users/${userId}/avatar/${avatar.id}/`);
    await this.prisma.avatar.delete({ where: { id: avatar.id } });
  }

  // Maps BodyMetrics' cm-valued columns to the flat key convention body:measure's result
  // schema already uses (CONTRACTS_AND_EVENTS.md §3.4) -- weight/footLength/footWidth are
  // dropped, not part of the avatar mesh input. Nulls are omitted, not coerced to 0.
  private mapMeasurements(bm: BodyMetrics): Record<string, number> {
    const entries: [string, number | null][] = [
      ['heightCm', bm.height],
      ['chestCm', bm.chest],
      ['waistCm', bm.waist],
      ['hipsCm', bm.hips],
      ['shoulderWidthCm', bm.shoulderWidth],
      ['armLengthCm', bm.armLength],
      ['inseamCm', bm.inseam],
      ['neckCircCm', bm.neckCirc],
    ];
    return Object.fromEntries(
      entries.filter((entry): entry is [string, number] => entry[1] !== null),
    );
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test --filter=@serendeva/api -- avatar.service.spec.ts`
Expected: PASS (9 tests)

- [ ] **Step 5: Typecheck**

Run: `pnpm typecheck --filter=@serendeva/api`
Expected: no errors

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/avatar/avatar.service.ts apps/api/src/modules/avatar/__tests__/avatar.service.spec.ts
git commit -m "feat(avatar): add AvatarService (create/regenerate, get, delete)"
```

---

## Task 6: `AvatarController` + `AvatarModule`

**Files:**
- Create: `apps/api/src/modules/avatar/avatar.controller.ts`
- Modify: `apps/api/src/modules/avatar/avatar.module.ts` (currently an empty `@Module({})` stub)

**Interfaces:**
- Consumes: `AvatarService` (Task 5), `AvatarResponseDto` (Task 3), `AvatarResultHandler` (Task 4), `JwtAuthGuard`/`CurrentUser`/`AuthUser` (`apps/api/src/common/guards/jwt-auth.guard.ts`, `apps/api/src/common/decorators/current-user.decorator.ts` — same imports `wardrobe.controller.ts` uses), `StorageService.getSignedUrl`.
- Produces: `POST /avatar`, `GET /avatar`, `DELETE /avatar` routes, registered in `AppModule` (already imports `AvatarModule` — `apps/api/src/app.module.ts:21` — no change needed there).

No unit test for the controller itself — it's a thin pass-through (same as `WardrobeController`, which also has no dedicated spec file); its behavior is covered by Task 8's e2e suite.

**Deviation from the spec's file list:** the spec's Architecture section lists a `dto/create-avatar.dto.ts`. This task deliberately does not create it — `POST /avatar`'s body has zero JSON fields (per `API_DESIGN.md` §5, only the two optional multipart files), so there is nothing for a Zod/`createZodDto` schema to validate; an empty DTO class would be a placeholder with no behavior. `@UploadedFiles()` alone is sufficient, matching how `WardrobeController` handles its own file field without a wrapper DTO.

- [ ] **Step 1: Write `avatar.controller.ts`**

```typescript
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { AvatarService } from './avatar.service';
import { AvatarResponseDto } from './dto/avatar-response.dto';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

@ApiTags('avatar')
@Controller('avatar')
@UseGuards(JwtAuthGuard)
export class AvatarController {
  constructor(
    private readonly avatar: AvatarService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'frontPhoto', maxCount: 1 },
        { name: 'sidePhoto', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_UPLOAD_BYTES } },
    ),
  )
  @ApiOperation({ summary: 'Create or regenerate the current avatar' })
  async create(
    @CurrentUser() user: AuthUser,
    @UploadedFiles()
    files: { frontPhoto?: Express.Multer.File[]; sidePhoto?: Express.Multer.File[] },
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    const traceId = (req as Request & { id?: string | number }).id?.toString() ?? 'unknown';
    const avatar = await this.avatar.createOrRegenerate(
      user.id,
      { frontPhoto: files.frontPhoto?.[0], sidePhoto: files.sidePhoto?.[0] },
      traceId,
    );
    return AvatarResponseDto.from(avatar, (k) => this.storage.getSignedUrl(k));
  }

  @Get()
  @ApiOperation({ summary: 'Get the current avatar status and asset URLs' })
  async get(@CurrentUser() user: AuthUser): Promise<Record<string, unknown>> {
    const avatar = await this.avatar.getAvatar(user.id);
    return AvatarResponseDto.from(avatar, (k) => this.storage.getSignedUrl(k));
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the current avatar' })
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.avatar.deleteAvatar(user.id);
  }
}
```

- [ ] **Step 2: Update `avatar.module.ts`**

Replace the stub:

```typescript
import { Module } from '@nestjs/common';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { AvatarResultHandler } from './avatar-result.handler';

/** Avatar module — create/regenerate/status/delete + avatar:generate enqueue + idempotent results. Phase 1. */
@Module({
  controllers: [AvatarController],
  providers: [AvatarService, AvatarResultHandler],
})
export class AvatarModule {}
```

- [ ] **Step 3: Build**

Run: `pnpm build --filter=@serendeva/api`
Expected: succeeds (confirms the module wires up cleanly under Nest's DI)

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/avatar/avatar.controller.ts apps/api/src/modules/avatar/avatar.module.ts
git commit -m "feat(avatar): add AvatarController, wire AvatarModule"
```

---

## Task 7: Wire the shared job-result infra to `avatar:generate`

**Files:**
- Modify: `apps/api/src/modules/jobs/queue-events.listener.ts:8`
- Modify: `apps/api/src/infrastructure/queue/job-result.service.ts` (the `DOMAIN_EVENT_BY_JOB_TYPE` map)

**Interfaces:**
- Consumes: nothing new.
- Produces: the `avatar` queue now has a `QueueEvents` subscriber (so `AvatarResultHandler`'s registration actually receives results), and a completed `avatar:generate` job emits `avatar.processed` — the same forward-looking domain-event seam `garment.processed` provides for `notification`'s future listener.

Without this task, `POST /avatar` would enqueue jobs that a worker could complete, but the API would never notice — `LISTENED_QUEUES` only contains `'garment'` today.

- [ ] **Step 1: Add `'avatar'` to `LISTENED_QUEUES`**

In `apps/api/src/modules/jobs/queue-events.listener.ts`, change:

```typescript
/** Every queue that currently has a registered JobResultHandler (Task 6 adds 'garment'). */
const LISTENED_QUEUES: readonly QueueName[] = ['garment'];
```

to:

```typescript
/** Every queue that currently has a registered JobResultHandler. */
const LISTENED_QUEUES: readonly QueueName[] = ['garment', 'avatar'];
```

- [ ] **Step 2: Add the `avatar:generate` domain event mapping**

In `apps/api/src/infrastructure/queue/job-result.service.ts`, change:

```typescript
const DOMAIN_EVENT_BY_JOB_TYPE: Partial<Record<JobType, string>> = {
  'garment:process': 'garment.processed',
};
```

to:

```typescript
const DOMAIN_EVENT_BY_JOB_TYPE: Partial<Record<JobType, string>> = {
  'garment:process': 'garment.processed',
  'avatar:generate': 'avatar.processed',
};
```

- [ ] **Step 3: Run the existing shared-infra tests to confirm no regression**

Run: `pnpm test --filter=@serendeva/api -- job-result.service.spec.ts`
Expected: PASS — existing garment-focused assertions are unaffected by the new map entry.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/jobs/queue-events.listener.ts apps/api/src/infrastructure/queue/job-result.service.ts
git commit -m "feat(avatar): subscribe QueueEvents to the avatar queue, add avatar.processed domain event"
```

---

## Task 8: E2E test

**Files:**
- Create: `apps/api/test/avatar.e2e-spec.ts`

**Interfaces:**
- Consumes: everything above, plus the same e2e scaffolding `wardrobe.e2e-spec.ts` established (`AppModule`, `S3_CLIENT` override, `registerAndLogin` helper, HMAC `signCallback` helper) — this task duplicates that scaffolding rather than importing it (no shared e2e-test-utils module exists yet; introducing one is out of scope for this plan per YAGNI — two call sites don't justify an abstraction yet).

- [ ] **Step 1: Write the full spec**

```typescript
import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import sharp from 'sharp';
import { Worker } from 'bullmq';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

function signCallback(timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', INTERNAL_SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
}

async function makeValidJpegBuffer(): Promise<Buffer> {
  return sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 120, g: 60, b: 200 } },
  })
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

function makeAvatarResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    meshKey: 'users/x/avatar/x/model.glb',
    thumbnailKey: 'users/x/avatar/x/thumb.webp',
    polyCount: 15000,
    fileSizeBytes: 2400000,
    photosDeleted: true,
    ...overrides,
  };
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Avatar (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService): S3Client => {
          const client = new S3Client({
            region: 'auto',
            endpoint: config.get<string>('storage.endpoint'),
            credentials: {
              accessKeyId: config.get<string>('storage.accessKeyId') ?? '',
              secretAccessKey: config.get<string>('storage.secretAccessKey') ?? '',
            },
            forcePathStyle: true,
          });
          client.send = vi.fn(async () => ({ Contents: [], IsTruncated: false })) as unknown as typeof client.send;
          return client;
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(async () => {
    const e2eUsers = await prisma.user.findMany({
      where: { email: { contains: '@e2e-avatar.test' } },
      select: { id: true },
    });
    const e2eUserIds = e2eUsers.map((u) => u.id);

    await prisma.avatar.deleteMany({ where: { user: { email: { contains: '@e2e-avatar.test' } } } });
    await prisma.bodyMetrics.deleteMany({ where: { user: { email: { contains: '@e2e-avatar.test' } } } });
    if (e2eUserIds.length > 0) {
      await prisma.processingJob.deleteMany({ where: { userId: { in: e2eUserIds } } });
    }
    await prisma.refreshToken.deleteMany({ where: { user: { email: { contains: '@e2e-avatar.test' } } } });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-avatar.test' } } });
  });

  it('creates an avatar from an uploaded photo and processes it via a real BullMQ round trip', async () => {
    const accessToken = await registerAndLogin(app, 'photo-roundtrip@e2e-avatar.test');
    const image = await makeValidJpegBuffer();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);
    expect(createRes.body.data.status).toBe('GENERATING');

    const job = await prisma.processingJob.findFirstOrThrow({
      where: { userId: expect.any(String) as unknown as string, type: 'avatar:generate' },
      orderBy: { createdAt: 'desc' },
    });

    const url = new URL(redisUrl);
    const worker = new Worker(
      'avatar',
      async (bullJob) => ({
        contractVersion: '1.0.0',
        jobId: bullJob.id,
        type: 'avatar:generate',
        status: 'COMPLETED',
        entityId: job.entityId,
        result: makeAvatarResult(),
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
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await worker.close();
    }

    const updated = await prisma.avatar.findUniqueOrThrow({ where: { id: job.entityId as string } });
    expect(updated.status).toBe('READY');
    expect(updated.polyCount).toBe(15000);
  }, 20000);

  it('creates an avatar from existing BodyMetrics with no uploaded photos', async () => {
    const accessToken = await registerAndLogin(app, 'metrics-based@e2e-avatar.test');
    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email: 'metrics-based@e2e-avatar.test' },
      select: { id: true },
    });
    // Stands in for Umaya's not-yet-built BodyMetrics endpoint -- inserted directly.
    await prisma.bodyMetrics.create({
      data: { userId, height: 175.5, chest: 96.2, waist: 82.1, hips: 98, source: 'manual' },
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(202);
    expect(res.body.data.status).toBe('GENERATING');
  });

  it('rejects avatar creation with neither a photo nor existing BodyMetrics', async () => {
    const accessToken = await registerAndLogin(app, 'no-input@e2e-avatar.test');
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);
  });

  it('applies a result via the signed HTTP callback', async () => {
    const accessToken = await registerAndLogin(app, 'callback@e2e-avatar.test');
    const image = await makeValidJpegBuffer();
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email: 'callback@e2e-avatar.test' },
      select: { id: true },
    });
    const job = await prisma.processingJob.findFirstOrThrow({ where: { userId, type: 'avatar:generate' } });

    const envelope = {
      contractVersion: '1.0.0',
      jobId: job.id,
      type: 'avatar:generate',
      status: 'COMPLETED',
      entityId: job.entityId,
      result: makeAvatarResult(),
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

    const updated = await prisma.avatar.findUniqueOrThrow({ where: { id: job.entityId as string } });
    expect(updated.status).toBe('READY');
  });

  it('rejects a second create while the first is still GENERATING', async () => {
    const accessToken = await registerAndLogin(app, 'conflict@e2e-avatar.test');
    const image = await makeValidJpegBuffer();

    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('frontPhoto', image, 'front2.jpg')
      .expect(409);
  });

  it('returns 404 when no avatar exists yet', async () => {
    const accessToken = await registerAndLogin(app, 'not-found@e2e-avatar.test');
    await request(app.getHttpServer())
      .get('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });

  it('deletes the avatar', async () => {
    const accessToken = await registerAndLogin(app, 'delete@e2e-avatar.test');
    const image = await makeValidJpegBuffer();
    await request(app.getHttpServer())
      .post('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('frontPhoto', image, 'front.jpg')
      .expect(202);

    await request(app.getHttpServer())
      .delete('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });
});
```

- [ ] **Step 2: Run the e2e suite**

Requires local Postgres + Redis running (`docker compose up -d postgres redis`).

Run: `pnpm test:e2e --filter=@serendeva/api -- avatar.e2e-spec.ts`
Expected: PASS (8 tests). If the project's e2e script name differs, check `apps/api/package.json`'s `test:e2e` script (matches how `wardrobe.e2e-spec.ts` is run).

- [ ] **Step 3: Commit**

```bash
git add apps/api/test/avatar.e2e-spec.ts
git commit -m "test(avatar): add e2e coverage for create/get/delete + both result channels"
```

---

## Task 9: Full verification + `PROGRESS.md`

**Files:**
- Modify: `PROGRESS.md` (Phase 1 checklist + Changelog)

- [ ] **Step 1: Run the full verification suite**

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

Expected: all green. If `docker compose up -d postgres redis` isn't already running, start it first — the e2e suite needs both.

- [ ] **Step 2: Tick the `PROGRESS.md` checkbox**

Find:

```
- [ ] **Avatar** — `avatar:generate` enqueue + status
```

Change to:

```
- [x] **Avatar** — `avatar:generate` enqueue + status, photo-based or `BodyMetrics`-based create/regenerate, `GET`/`DELETE /avatar`, idempotent result handling via the shared `JobResultService`. `POST /avatar/try-on` deferred (undefined contract surface — see `docs/superpowers/specs/2026-08-04-avatar-module-design.md`).
```

- [ ] **Step 3: Add a dated Changelog entry**

Append to the `## Changelog` section (after the most recent entry):

```markdown
- **2026-08-05:** **Avatar Module complete.** `AvatarModule` ships create-or-regenerate (`POST /avatar`, photo-based via `FileFieldsInterceptor` or existing-`BodyMetrics`-based, unique-per-user `upsert`), `GET /avatar` (status + signed mesh/thumbnail URLs), `DELETE /avatar` (R2-prefix-then-row ordering), and `AvatarResultHandler` (registers with the existing shared `JobResultService` state machine, no new shared infra). `QueueEventsListener` now subscribes to the `avatar` queue alongside `garment`. Decoupled from Umaya's not-yet-built `user`/`BodyMetrics` module by reading the `BodyMetrics` table directly — same no-cross-module-call pattern `wardrobe` uses for its own tables; the metrics-based path activates automatically once her endpoint ships. `POST /avatar/try-on` deferred — its job type/schema/cache table don't exist anywhere in the registry yet (new contract surface, cross-repo with Chamath's worker), tracked as a follow-up. New additive error code `AVATAR_NOT_FOUND` (404). Full verification: lint/typecheck/build/test all green (see commit history on `feature/SEV-8-avatar-module`).
```

- [ ] **Step 4: Commit**

```bash
git add PROGRESS.md
git commit -m "docs(progress): close avatar module (create/status/delete)"
```

- [ ] **Step 5: Open the PR**

```bash
git push -u origin feature/SEV-8-avatar-module
gh pr create --base develop --title "feat(avatar): avatar module — create/regenerate, status, delete" --body "$(cat <<'EOF'
## Summary
- Avatar create-or-regenerate (photo-based or existing-BodyMetrics-based), status, delete
- Reuses the shared JobResultService/QueueEvents infra wardrobe built — no new shared infra
- Decoupled from Umaya's in-progress user/BodyMetrics module (reads the Prisma table directly)
- try-on deferred — its contract (job type, schemas, cache table) doesn't exist yet; separate follow-up

## Test plan
- [x] Unit: avatar.service.spec.ts, avatar-result.handler.spec.ts, avatar-response.dto.spec.ts
- [x] E2E: avatar.e2e-spec.ts (photo round-trip via real BullMQ Worker, BodyMetrics-based create, HTTP callback, regenerate-conflict 409, 404, delete)
- [x] pnpm lint / typecheck / build / test all green

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Report the PR URL back once created.
