# Avatar Try-On Endpoint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `POST /avatar/try-on`: validate preconditions, serve a provably-fresh cached render (200) or enqueue `avatar:render-try-on` (202), and persist the worker's result into a durable cache.

**Architecture:** New `TryOnService` + `AvatarTryOnResultHandler` inside `AvatarModule`, reusing `QueueService.enqueue` and the shared idempotent `JobResultService`. A pure `buildTryOnInput()` turns (avatar, outfit) into the contract payload plus a deterministic `contentHash` that decides cache freshness. A new `TryOnRender` table is the cache (one row per user+outfit); a partial unique index on `ProcessingJob` makes "one active render per outfit" atomic.

**Tech Stack:** NestJS, Prisma 7 (hand-written SQL only inside the migration for the partial unique index), BullMQ, Zod + `nestjs-zod`, Vitest, real Postgres + Redis for e2e.

**Spec:** `docs/superpowers/specs/2026-08-13-avatar-try-on-contract-design.md`, `AGENTS/API_DESIGN.md` (`POST /avatar/try-on`, errors §12), `AGENTS/CONTRACTS_AND_EVENTS.md` §3.6/§4.3/§6, `AGENTS/SECURITY.md` (AI endpoints 20/min), `AGENTS/DATA_LIFECYCLE.md`. Contract schemas already exist in `packages/types/src/contracts.ts` (`avatarRenderTryOnDataSchema`, `avatarRenderTryOnResultSchema`, `CONTRACT_VERSION 1.1.0`). **No contract change in this plan.**

Branch: `feature/SEV-12-avatar-try-on` (off updated `develop`).

## Design decisions (spec gaps — my calls, Dimath to veto)

1. **Scope vs the `outfit` module.** `Outfit`/`OutfitItem` tables exist but no endpoint creates them (Umaya's lane, W3–5). This plan builds try-on against those tables; tests seed outfits via Prisma. Mobile cannot get an `outfitId` until `POST /outfits` exists → **follow-up plan: minimal `POST /outfits` + `GET /outfits/:id` (coordinate with Umaya first).** Also needed by mobile: `GET /jobs/:jobId` (documented, not built) — follow-up plan.
2. **"Renderable" item** (spec leaves it undefined): garment owned by the caller, `status = READY`, `processedImageKey` non-null (3D asset keys are included when a `Garment3DAsset` exists, but none is ever written today). Vendor catalog items (`catalogItemId`) are renderable only when a `Catalog3DAsset` row exists. Non-renderable items are **omitted** from the payload; if none remain → `409 OUTFIT_NOT_READY`.
3. **Cache = `TryOnRender` table**, one row per `(userId, outfitId)`, overwritten by each completed render. A hit requires `avatarId` and `contentHash` to equal the current ones.
4. **`contentHash`** = sha256 of canonical JSON (sorted keys) of: `avatarId`, **`avatar.processedAt` (ISO)**, `avatarMeshKey`, `outfitId`, the ordered renderable `items` (as sent to the worker), and `options` (output, pose). `processedAt` is required because the mesh key `users/{u}/avatar/{avatarId}/model.glb` is **stable across regenerations** (it is overwritten in place). `options` are included so a PREVIEW-only render never satisfies a BOTH request.
5. **Hash persistence:** add nullable `ProcessingJob.inputHash` so the result handler writes the cache row with the hash computed **at request time**, not recomputed at completion (avoids caching a stale render under a newer avatar).
6. **Atomic active-job guard:** partial unique index on `ProcessingJob("userId","entityId") WHERE type='avatar:render-try-on' AND status IN ('QUEUED','PROCESSING')` with `entityType='outfit'`, `entityId=outfitId`. `P2002` → `409 JOB_ALREADY_ACTIVE`. Nothing in the API ever moves a job to `PROCESSING`, so "active" means `QUEUED|PROCESSING` (as wardrobe does).
7. **Stuck jobs:** before creating, fail try-on jobs for the same `(user, outfit)` still active after 15 min (`code: 'TIMED_OUT'`) so a dead worker cannot block an outfit forever. Late results for a failed job are ignored (terminal states immutable).
8. **Quota:** max 3 active try-on jobs per user → `429 JOB_QUEUE_LIMIT` (documents nothing today; new row in OPERATIONS table).
9. **Throttle:** `@Throttle({ default: { limit: 20, ttl: 60_000 } })` (SECURITY.md: AI endpoints 20/min), not the 5/min of avatar create.
10. **`estimatedSeconds`:** constant `30` in `avatar.config` (matches API_DESIGN example).
11. **200 vs 202:** a valid cache hit wins immediately even if an old-version job is still active. No `Idempotency-Key` (global work, G8).
12. **Stale R2 artifacts** from overwritten renders and cascade-deleted rows are left for the `assets:sweep-orphans` platform job (not built yet).
13. **FK-race:** result handler pre-checks that avatar and outfit still exist inside its transaction and skips the cache write if not (an FK error would abort the Postgres transaction and leave the job stuck non-terminal).

## Global Constraints

- TypeScript `strict`; no `any`, no non-null `!`; const objects; explicit return types on public functions; `readonly` where possible.
- Controller thin → service → `PrismaService`; `select` only needed fields; Prisma only (SQL only inside the migration file for the partial unique index).
- DB record created **before** enqueue; R2 keys in DB, signed URLs minted in the response; heavy work only via BullMQ.
- Result handling idempotent; terminal job states immutable; `updateMany` (not `update`) for rows that may have been deleted mid-flight.
- New error codes additive: `OUTFIT_NOT_FOUND` 404, `OUTFIT_NOT_READY` 409, `JOB_ALREADY_ACTIVE` 409 (already documented; no classes exist yet). `AVATAR_NOT_READY` stays 409.
- Never log R2 keys of body photos or measurements; try-on touches neither.
- Conventional Commits; PR ≤ 2000 changed lines.

## Review Focus

- Two concurrent identical requests: exactly one 202, the other 409 `JOB_ALREADY_ACTIVE`; only one `ProcessingJob` row and one queue entry (Task 5, Task 8).
- Avatar regenerated after a cached render (same mesh key, new `processedAt`) must miss the cache (Task 3, Task 8).
- Outfit edited (item added/removed, garment reprocessed) must miss the cache (Task 3).
- Request after the user deletes the avatar, or avatar `GENERATING`/`FAILED`/no `meshKey` → 404/409 with correct code, nothing enqueued (Task 5).
- Outfit owned by another user, or containing another user's garment → 404 / item omitted, never leaked (Task 5).
- Worker result arrives after the outfit/avatar was deleted: job still reaches COMPLETED, no FK crash, no cache row (Task 6).
- Duplicate/replayed result (both delivery channels) → cache written once, job terminal state unchanged (Task 6).
- Enqueue fails (Redis down) after the job row exists → row marked FAILED, active-slot freed, 5xx/503 (Task 5).

---

### Task 1: Schema — `TryOnRender`, `ProcessingJob.inputHash`, active-job index

**Files:**
- Modify: `packages/database/prisma/schema.prisma`
- Create: migration `add_try_on_render` (`pnpm --filter=@serendeva/database exec prisma migrate dev --name add_try_on_render --create-only`, then append the partial unique index SQL, then apply)
- Modify: `AGENTS/DATABASE_SCHEMA.md`

**Interfaces:**
- Produces model `TryOnRender` (`@@map("try_on_renders")`): `id` cuid, `userId`, `avatarId`, `outfitId`, `contentHash String`, `previewKey String`, `sceneKey String?`, `thumbnailKey String?`, `jobId String`, `createdAt`, `updatedAt @updatedAt`; `@@unique([userId, outfitId])`; relations to `User`, `Avatar`, `Outfit` with `onDelete: Cascade`; reverse relation fields added on those three models.
- Produces `ProcessingJob.inputHash String?`.
- Produces index SQL: `CREATE UNIQUE INDEX "processing_jobs_active_try_on_key" ON "processing_jobs"("userId","entityId") WHERE "type" = 'avatar:render-try-on' AND "status" IN ('QUEUED','PROCESSING');`

- [ ] **Step 1:** Edit the schema; create the migration with `--create-only`; append the index SQL (commented as hand-written per `DATA_LIFECYCLE.md` §7 carve-out); apply with `prisma migrate dev`.
- [ ] **Step 2:** Verify: `pnpm db:generate && pnpm typecheck --filter=@serendeva/api` PASS; run the migration against the DB and insert two `QUEUED` try-on rows for the same user+entity via a throwaway `psql`/Prisma script → second fails with unique violation; a `COMPLETED` + `QUEUED` pair succeeds. Expected: both behaviours observed.
- [ ] **Step 3:** Update `DATABASE_SCHEMA.md` (model + index + `inputHash`).
- [ ] **Step 4:** Commit `feat(database): add try-on render cache and active-job index`.

### Task 2: Shared types — request schema and response shapes

**Files:** Create `packages/types/src/try-on.ts`; modify `packages/types/src/index.ts`; test `packages/types/src/__tests__/try-on.spec.ts`.

**Interfaces:**
- Produces `avatarTryOnRequestSchema = z.object({ outfitId: z.string().min(1), output: z.enum(['PREVIEW','SCENE','BOTH']).default('BOTH'), pose: z.enum(['FRONT_STANDING','THREE_QUARTER_STANDING']).default('FRONT_STANDING') }).strict()` / `AvatarTryOnRequest`; `interface TryOnQueuedResponse { readonly jobId: string; readonly status: 'QUEUED'; readonly estimatedSeconds: number }`; `interface TryOnRenderResponse { readonly avatarId; outfitId; previewUrl: string; sceneUrl: string | null; thumbnailUrl: string | null; readonly cached: true }`. Option enums must be derived from (or asserted equal to) the contract's `avatarRenderTryOnDataSchema.shape.options` so they cannot drift.

- [ ] **Step 1: Failing tests:** defaults applied (`{outfitId:'o'}` → BOTH/FRONT_STANDING); rejects empty `outfitId`, unknown pose, unknown keys; a drift test asserting the request enums equal the contract's option enums.
- [ ] **Step 2:** `pnpm test --filter=@serendeva/types` — FAIL.
- [ ] **Step 3:** Implement and export. **Step 4:** tests + typecheck + lint + `generate:contract-schema` shows no diff (contract untouched). **Step 5:** Commit `feat(types): add avatar try-on request and response types`.

### Task 3: Pure input builder + content hash

**Files:** Create `apps/api/src/modules/avatar/try-on/try-on-input.ts`; test `apps/api/src/modules/avatar/try-on/__tests__/try-on-input.spec.ts`.

**Interfaces:**
- Produces `buildTryOnInput(source: TryOnSource): { data: AvatarRenderTryOnData; contentHash: string }` where `TryOnSource` = `{ userId; avatar: {id, meshKey, processedAt: Date | null}; outfit: {id, items: readonly OutfitItemSource[]}; options: {output, pose} }` and `OutfitItemSource` = `{ id, garment: {userId, status, processedImageKey, asset3D: {meshKey, textureKey} | null} | null, catalogItem: {asset3D: {meshKey, textureKey} | null} | null, garmentId: string | null, catalogItemId: string | null, category }`. Items are taken in the order given (caller sorts by `createdAt, id`). Returns `data.items` empty when nothing is renderable (caller maps to `OUTFIT_NOT_READY`). `canonicalJson(value: unknown): string` helper (sorted keys, no whitespace) exported for tests.

- [ ] **Step 1: Failing tests** (all with exact assertions): garment READY + image → one item with `meshKey/textureKey` null; garment with `asset3D` → keys copied; garment `PROCESSING`/`FAILED`/no `processedImageKey`/owned by another user → omitted; catalog item with asset → included, without → omitted; empty result when none renderable; hash is identical for identical input and **independent of object key order**; hash changes when each of these changes: `avatar.processedAt`, `avatar.meshKey`, a garment `processedImageKey`, adding/removing an item, `options.output`, `options.pose`; hash does **not** change when an irrelevant field (garment name) changes (not part of the source type — assert via type); `processedAt: null` hashes differently from a date.
- [ ] **Step 2:** run — FAIL. **Step 3:** implement with `node:crypto` sha256; no I/O. **Step 4:** run — PASS. **Step 5:** Commit `feat(avatar): add try-on input builder with content hash`.

### Task 4: Exceptions

**Files:** Create `apps/api/src/common/exceptions/job-already-active.exception.ts` (shared, mirrors `job-queue-limit.exception.ts`); `apps/api/src/modules/avatar/exceptions/try-on.exceptions.ts` (`OutfitNotFoundException` 404 `OUTFIT_NOT_FOUND`, `OutfitNotReadyException` 409 `OUTFIT_NOT_READY`, `AvatarNotReadyException` 409 `AVATAR_NOT_READY` taking a reason string for the message); test `.../__tests__/try-on.exceptions.spec.ts`.

- [ ] **Step 1:** Failing tests: each exception has the right `getStatus()` and `code`, and satisfies `HasErrorCode`. **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** Commit `feat(avatar): add try-on exceptions`.

### Task 5: `TryOnService.request`

**Files:** Create `apps/api/src/modules/avatar/try-on/try-on.service.ts`; add `TRY_ON_ESTIMATED_SECONDS = 30`, `TRY_ON_MAX_ACTIVE_PER_USER = 3`, `TRY_ON_STALE_AFTER_MS = 15 * 60_000` to `apps/api/src/modules/avatar/avatar.config.ts` (create if absent, follow `calendar.config.ts` style); test `.../__tests__/try-on.service.spec.ts`.

**Interfaces:**
- Consumes: `PrismaService`, `QueueService.enqueue`, `StorageService.getSignedUrl`, `buildTryOnInput`, Task 4 exceptions, `JobQueueLimitException`, `AvatarNotFoundException`.
- Produces `TryOnService.request(userId: string, request: AvatarTryOnRequest, traceId: string): Promise<{ kind: 'cached'; body: TryOnRenderResponse } | { kind: 'queued'; body: TryOnQueuedResponse }>`.

Flow (each step is a test):
1. Load avatar by `userId` → none: `AvatarNotFoundException`; `status !== 'READY'` or `meshKey` null → `AvatarNotReadyException`.
2. Load outfit `findFirst({id, userId})` with items (`orderBy: [{createdAt:'asc'},{id:'asc'}]`) + garment (+`asset3D`) + catalog item asset → none: `OutfitNotFoundException`.
3. `buildTryOnInput`; empty items → `OutfitNotReadyException`.
4. Cache lookup by `(userId, outfitId)`; hit only if `avatarId` and `contentHash` equal → `{kind:'cached'}` with signed URLs (null keys → null URL), `cached: true`.
5. Fail stale active try-on jobs for this `(userId, outfitId)` older than `TRY_ON_STALE_AFTER_MS` (`updateMany` → `FAILED`, `errorCode 'TIMED_OUT'`).
6. Active count for the user `>= TRY_ON_MAX_ACTIVE_PER_USER` → `JobQueueLimitException`.
7. `processingJob.create({type, status:'QUEUED', contractVersion, traceId, payload: data, inputHash: contentHash, userId, entityType:'outfit', entityId: outfitId})`; `P2002` → `JobAlreadyActiveException`.
8. `queue.enqueue(QUEUE_NAMES.AVATAR, JOB_TYPES.AVATAR_RENDER_TRY_ON, job.id, traceId, userId, data)`; on throw → `processingJob.updateMany({where:{id, status:'QUEUED'}, data:{status:'FAILED', errorCode:'ENQUEUE_FAILED', completedAt}})` then rethrow.
9. Return `{kind:'queued', body:{jobId, status:'QUEUED', estimatedSeconds}}`.

- [ ] **Step 1: Failing unit tests** (in-memory Prisma fake like `avatar.service.spec.ts`): one test per numbered step above, plus: another user's outfit → `OUTFIT_NOT_FOUND` and no job created; foreign-owned garment in own outfit → omitted; cache row with stale `contentHash` → falls through to enqueue; cache hit with null `sceneKey` → `sceneUrl: null`; active job from a previous content version does not block a cache hit; enqueue failure frees the slot and rethrows; `P2002` mapped; payload stored on the job equals what was enqueued; nothing enqueued on any precondition failure.
- [ ] **Step 2:** FAIL. **Step 3:** implement; keep methods small (`loadAvatar`, `loadOutfit`, `findFreshCache`, `reapStaleJobs`, `createJob`). **Step 4:** PASS + typecheck + lint. **Step 5:** Commit `feat(avatar): add try-on request service`.

### Task 6: `AvatarTryOnResultHandler`

**Files:** Create `apps/api/src/modules/avatar/try-on/avatar-try-on-result.handler.ts`; test `.../__tests__/avatar-try-on-result.handler.spec.ts`; add `'avatar:render-try-on': 'avatar.try-on.processed'` to `DOMAIN_EVENT_BY_JOB_TYPE` in `infrastructure/queue/job-result.service.ts` (+ its spec).

**Interfaces:** `readonly jobType = JOB_TYPES.AVATAR_RENDER_TRY_ON`; `onModuleInit` registers with `JobResultService`; `onCompleted(tx, job, rawResult)` parses `avatarRenderTryOnResultSchema`, loads `processingJob.inputHash` and `payload`'s `avatarId/outfitId`, verifies result ids equal payload ids (mismatch → log and skip cache write, still return `{entityId}`), checks avatar and outfit rows still exist (`count`), then `tryOnRender.upsert` keyed `(userId, outfitId)` with `contentHash = inputHash`; returns `{ entityId: job.entityId }`. `onFailed` returns `{ entityId }` (no cache change).

- [ ] **Step 1: Failing tests:** completes → cache row written with request-time hash; second `onCompleted` replay leaves one row; result for deleted avatar or deleted outfit → no row, no throw; id mismatch → no row; missing `inputHash` → no row, logged; invalid result shape → `ZodError` propagates (transaction rolls back, matching other handlers); `onFailed` leaves an existing (older) cache row intact; event map contains the new type.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** Commit `feat(avatar): persist try-on renders from worker results`.

### Task 7: Controller route, DTOs, module wiring

**Files:** Create `apps/api/src/modules/avatar/dto/avatar-try-on-request.dto.ts` (`createZodDto(avatarTryOnRequestSchema)`); modify `avatar.controller.ts` (add `@Post('try-on')`), `avatar.module.ts` (providers `TryOnService`, `AvatarTryOnResultHandler`); test `.../__tests__/avatar-try-on.http.spec.ts`.

**Interfaces:** `POST /avatar/try-on`, `@UseGuards(JwtAuthGuard)` (class level), `@Throttle({default:{limit:20, ttl:60_000}})`, `@ApiOperation`, `@ApiBearerAuth`, `@ApiResponse` for 200 and 202, `@Res({ passthrough: true })` to set status 200 for `cached` and 202 for `queued`; traceId extraction identical to the existing create route (reuse, do not copy-paste a second variant — extract a tiny shared helper if a third copy would appear).

- [ ] **Step 1: Failing HTTP tests** (fake services, real pipe/filter/interceptor as in `calendar.http.spec.ts`): 401 without token; 400 on missing `outfitId`, unknown pose, extra keys; defaults forwarded to the service; cached → 200 with envelope and `cached:true`; queued → 202 `{jobId,status:'QUEUED',estimatedSeconds}`; error codes pass through (`OUTFIT_NOT_FOUND` 404, `JOB_ALREADY_ACTIVE` 409); OpenAPI document lists `/api/v1/avatar/try-on` with bearer security.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS + typecheck + lint + `/docs` renders. **Step 5:** Commit `feat(avatar): add POST /avatar/try-on`.

### Task 8: End-to-end

**Files:** Create `apps/api/test/avatar-try-on.e2e-spec.ts` (bootstrap, throttler/S3 overrides and cleanup copied from `avatar.e2e-spec.ts`; email domain `@e2e-tryon.test`; cleanup also deletes `tryOnRender`, `outfitItem`, `outfit`, `garment`).

- [ ] **Step 1: Write cases** (real Postgres+Redis+BullMQ; seed user, READY avatar with `meshKey`/`processedAt`, READY garments with `processedImageKey`, an `Outfit` + `OutfitItem`s via Prisma): no avatar → 404 `AVATAR_NOT_FOUND`; avatar `GENERATING` → 409 `AVATAR_NOT_READY`; unknown/foreign outfit → 404 `OUTFIT_NOT_FOUND`; outfit with only non-READY garments → 409 `OUTFIT_NOT_READY`; happy path 202 → in-process BullMQ `Worker` returns a valid result envelope → poll DB for COMPLETED → second identical request is **200 cached with signed URLs**; PREVIEW-only render then BOTH request → 202 (options in hash); bump `avatar.processedAt` → 202 again; change a garment's `processedImageKey` → 202; **`Promise.all` of two identical requests → one 202, one 409 `JOB_ALREADY_ACTIVE`, exactly one `ProcessingJob` row**; 4th concurrent request for a different outfit → 429 `JOB_QUEUE_LIMIT`; stale (>15 min) active job is reaped and a new request succeeds; result for an outfit deleted mid-flight → job COMPLETED, no `tryOnRender` row; replayed callback (signed HTTP) after completion → no change; other user's token cannot obtain this user's render.
- [ ] **Step 2:** `pnpm test --filter=@serendeva/api -- avatar-try-on.e2e` PASS. **Step 3:** Full verification: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, contract-schema check (no diff).
- [ ] **Step 4:** Commit `test(avatar): add try-on e2e coverage`.

### Task 9: Docs and tracker

**Files:** `AGENTS/API_DESIGN.md` (cache semantics: hit requires same avatar version/outfit content/options; 200 vs 202; `JOB_QUEUE_LIMIT` for try-on; stale-job reaping), `AGENTS/CONTRACTS_AND_EVENTS.md` (cache table + hash definition, `avatar.try-on.processed` event), `AGENTS/OPERATIONS_AND_RELIABILITY.md` §5 (try-on: 3 active/user, 15 min stale), `PROGRESS.md` (tick `POST /avatar/try-on`, note follow-ups: `POST /outfits`, `GET /jobs/:jobId`, orphan sweep), `apps/mobile` TryOnScreen stale comment noted for Malan (do not edit mobile here).

- [ ] **Step 1:** Edit docs; `graphify update .`. **Step 2:** Commit `docs: document avatar try-on endpoint and cache`.

## Self-review notes

- Spec coverage: preconditions → Task 5; 202/200 → Tasks 5, 7; cache table + hash → Tasks 1, 3, 6; `JOB_ALREADY_ACTIVE` atomicity → Tasks 1, 5, 8; result persistence/idempotency → Task 6; docs → Task 9. Not covered by design (decisions 1, 11, 12): outfit creation endpoint, `GET /jobs/:jobId`, Idempotency-Key, orphan sweeping, mobile wiring.
- Types: `TryOnSource`, `buildTryOnInput`, `TryOnService.request` result union, `inputHash`, `TryOnRender` fields and config constant names are used identically across Tasks 1, 3, 5, 6.
- Known residual risks (accepted): TOCTOU between handler's existence pre-check and upsert; R2 objects orphaned until the sweeper exists; a cached row can point at artifacts removed by a future sweeper.
