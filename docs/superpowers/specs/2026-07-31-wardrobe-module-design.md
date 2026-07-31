# Wardrobe Module — Design

**Owner:** Dimath (`wardrobe`, wk5-6 per `AGENTS/WORKLOAD_DISTRIBUTION.md`). **Status:** approved, pending implementation plan.

## Goal

Garment CRUD + the `garment:process` async pipeline: upload a photo, enqueue it for AI processing (`serendeva-ai`, separate repo), and land the classified/background-removed result back on the `Garment` row — idempotently, regardless of which of the two result-delivery channels (`QueueEvents` or the signed HTTP callback) fires, or fires twice. This is `storage` module's (merged, `develop`) first real caller.

## Non-goals

- **3D generation (`garment:generate-3d`).** Stage-1.5, behind a feature flag per `CONTRACTS_AND_EVENTS.md` §3.3 — `options.generate3d` stays `false` always in this pass. `GET /wardrobe/garments/:id/3d` still exists (per `API_DESIGN.md` §4) but returns an empty/unavailable shape, never a real mesh.
- **`GET /wardrobe/analysis`, `GET /wardrobe/gaps`.** Both SRS stories (FR-23/FR-25) assume signal this codebase doesn't have yet — `/gaps`'s own spec example reasons about calendar events ("40% of your events this month are outdoors"), and neither Calendar nor an AI style-profiling module exists. Deferred to a follow-on slice once those modules land. `GET /wardrobe/stats` (pure DB aggregation, no external signal needed) ships in this pass.
- **`GET /styles/recommendations`** (SRS FR-24) — separate concern, not part of `WORKLOAD_DISTRIBUTION.md`'s wk5-6 scope for this module.
- **WebSocket delivery of `job:completed`/`job:failed`.** The gateway lives in the `notification` module (Umaya, wk5-6 her own track), which doesn't exist yet. This module emits the in-process `garment.processed` domain event (named in `CONTRACTS_AND_EVENTS.md` §1's registry) so notification's future listener has a stable seam — nothing consumes it yet.
- **Real cross-repo test against `serendeva-ai`.** That repo doesn't exist in this workspace. The callback path is e2e-tested by computing a real HMAC signature and POSTing directly; the `QueueEvents` path is e2e-tested with a tiny in-process BullMQ `Worker` stub standing in for the real worker. Neither touches the actual AI repo — first real contract test happens when that repo's worker exists (Chamath's side).

## Architecture

```
apps/api/src/infrastructure/queue/
  job-result.service.ts        # NEW — shared idempotent result state machine (registry §4.3)
  job-result-handler.interface.ts  # NEW — per-job-type handler contract + JOB_RESULT_HANDLERS DI token

apps/api/src/modules/jobs/      # NEW — thin, internal-only, not wardrobe-owned
  jobs.module.ts
  jobs.controller.ts            # POST /internal/jobs/:jobId/callback
  internal-callback.guard.ts    # HMAC verify (registry §4.4)
  queue-events.listener.ts      # BullMQ QueueEvents subscriber(s) -> JobResultService.handle()

apps/api/src/modules/wardrobe/
  wardrobe.module.ts
  wardrobe.controller.ts        # list/upload/get/patch/delete/3d + stats
  wardrobe.service.ts           # CRUD, quota checks, enqueue, deletion ordering
  garment-result.handler.ts     # implements JobResultHandler for 'garment:process'
  dto/
    create-garment.dto.ts
    update-garment.dto.ts
    garment-filter.dto.ts
  exceptions/wardrobe.exceptions.ts
  __tests__/

apps/api/src/main.ts            # MODIFY — exclude 'internal' from the /api/v1 global prefix
```

`JobResultService` lives in `infrastructure/queue/` (not `wardrobe/`) because `CONTRACTS_AND_EVENTS.md` §4.1 frames it as shared infra ("shared by `QueueEvents` listener and callback controller"), and `avatar` (wk7-8) will need the identical state-machine skeleton — only its per-type handler differs. Building the shared skeleton now with a one-entry handler registry avoids a forced refactor later without speculatively building support for job types that don't exist yet.

## Job-result handling — one core, two entry points

```typescript
// job-result-handler.interface.ts
export const JOB_RESULT_HANDLERS = Symbol('JOB_RESULT_HANDLERS');

export interface JobResultHandler {
  readonly jobType: JobType; // e.g. 'garment:process'
  onCompleted(
    tx: Prisma.TransactionClient,
    job: ProcessingJob,
    result: unknown,
  ): Promise<{ entityId: string }>;
  onFailed(
    tx: Prisma.TransactionClient,
    job: ProcessingJob,
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }>;
}
```

The handler methods take a `Prisma.TransactionClient`, not the module's own injected `PrismaService` — this is what makes step 4 below a real atomic guarantee rather than a hopeful comment. A handler that used its own `PrismaService` instead would write outside the transaction, and a crash between the `ProcessingJob` update and the handler's domain write would leave the job permanently `COMPLETED` while the `Garment` row stays stuck at `PROCESSING` forever — the idempotency guard (step 2) would then suppress any retry, since duplicates are filtered against `ProcessingJob.status`, not the domain row's own state. There is no such recovery path *within* this state machine, so the atomicity has to be real, not implied.

`JobResultService.handle(envelope: ResultEnvelope)`:
1. `prisma.processingJob.findUnique({ where: { id: envelope.jobId } })`. Not found → log warn, return (never throw — registry §4.3 rule 1).
2. If `job.status` is already `COMPLETED` or `FAILED` → no-op, return (duplicate from the other channel, a retry, or a worker restart).
3. Look up the registered `JobResultHandler` for `envelope.type` (a `Map<JobType, JobResultHandler>` built from the injected `JOB_RESULT_HANDLERS` multi-provider array). No handler registered → log error (contract drift — a job type is being processed that nothing on the platform side knows how to apply), return.
4. `await prisma.$transaction(async (tx) => { await tx.processingJob.update(...); const { entityId } = envelope.status === 'COMPLETED' ? await handler.onCompleted(tx, job, envelope.result) : await handler.onFailed(tx, job, envelope.error); return entityId; })` — the `ProcessingJob` transition and the handler's domain write commit together or not at all.
5. After the transaction commits, emit `garment.processed` (or the type-appropriate past-tense event) via `EventEmitter2` — deliberately outside the transaction, so a slow/failed event emission can never roll back a successfully-committed DB state.
6. Log a `contractVersion` major-mismatch as an error metric (registry §4.3 rule 4) — compare only the major segment.

**`QueueEventsListener`** (in `modules/jobs/`): one BullMQ `QueueEvents` instance per queue name that has a registered handler (today: `garment`). On `completed`, fetches the job's return value from the `Queue` (needed because `QueueEvents`'s own `completed` payload only carries a stringified `returnvalue`), parses it with `resultEnvelopeSchema`, calls `JobResultService.handle`. On `failed`, builds the envelope's `FAILED` shape from the event's `failedReason` + the job's stored error state.

**`JobsController`** (`modules/jobs/jobs.controller.ts`): `POST /internal/jobs/:jobId/callback`, guarded by `InternalCallbackGuard` (registry §4.4: `hex(HMAC-SHA256(INTERNAL_SERVICE_SECRET, "${timestamp}.${rawBody}"))`, constant-time compare via `crypto.timingSafeEqual`, reject on skew > 300s or body > 1MB), body parsed with `resultEnvelopeSchema`, calls the same `JobResultService.handle`. Requires access to the **raw** request body for signature verification — needs `bodyParser: false` + a raw-body middleware scoped to this one route, since the rest of the app uses Express's parsed-JSON body globally.

Route lives outside `/api/v1` (matches `API_DESIGN.md`'s `POST /internal/jobs/:jobId/callback`, no version prefix, same pattern as `/health`) — `main.ts`'s `setGlobalPrefix` exclude list gets `'internal/jobs/(.*)'` alongside the existing `health`/`health/ready` entries.

## Wardrobe CRUD

- **`POST /wardrobe/garments`** (multipart) — controller uses `@UseInterceptors(FileInterceptor('image', { limits: { fileSize: 10 * 1024 * 1024 } }))`, matching `StorageService`'s own 10MB cap so an oversized upload is rejected by Multer before it's even fully buffered into memory, not just after — this is exactly the wiring `storage`'s design spec (`docs/superpowers/specs/2026-07-30-storage-module-design.md`, non-goal #2) deferred to this module. `WardrobeService.createGarment`:
  1. Quota checks: `prisma.garment.count({ where: { userId } })` < 500 (`GARMENT_LIMIT_EXCEEDED`, 400); active `garment:process` `ProcessingJob` count (`status IN (QUEUED, PROCESSING)`) < 5 (`JOB_QUEUE_LIMIT`, 429) — both exact values from `OPERATIONS_AND_RELIABILITY.md` §5.
  2. Create `Garment` row (`status: UPLOADING`) — record-before-upload (`DATA_LIFECYCLE.md` §2).
  3. `storageService.uploadSanitized(image, \`users/${userId}/garments/${garment.id}/original\`)`.
  4. Update `Garment` (`originalImageKey`, `status: PROCESSING`); create `ProcessingJob` row (`id` will be the BullMQ `jobId`, `type: 'garment:process'`, `payload`: the job data); `queueService.enqueue('garment', 'garment:process', job.id, { garmentId, originalImageKey, options: { generate3d: false } })`.
  5. Return `202` with the `Garment` (status `PROCESSING`) — matches `AGENT_GUIDELINES.md`'s "heavy work always enqueued, never synchronous."
- **`GET /wardrobe/garments`** — paginated (max 100/page per `CLAUDE.md`), filtered via `garmentFilterSchema` (category/style/season/isFavorite), sorted (`createdAt`/`lastWornAt`, per `API_DESIGN.md`'s example query params).
- **`GET /wardrobe/garments/:id`** — 404 `GARMENT_NOT_FOUND` if missing or not owned by the caller (ownership check is a `WHERE userId = :callerId AND id = :id`, never a separate existence-then-ownership check — avoids leaking existence of other users' garments).
- **`PATCH /wardrobe/garments/:id`** — `updateGarmentSchema` (name/category/style/season/isFavorite only — never status, never the AI-owned classification fields).
- **`DELETE /wardrobe/garments/:id`** — `storageService.deletePrefix(\`users/${userId}/garments/${id}/\`)` **then** `prisma.garment.delete` (`DATA_LIFECYCLE.md` §5: R2 objects first, row second — a dangling row is visible/fixable, an orphaned object is invisible). Cascades `GarmentMetadata`/`Garment3DAsset`/`OutfitItem.garmentId` (`SetNull`) via existing schema relations — no extra code needed.
- **`GET /wardrobe/garments/:id/3d`** — returns `{ meshUrl: null, thumbnailUrl: null, available: false }` for every garment in this pass (3D generation out of scope) — not an error, just an honestly-empty result.
- **`GET /wardrobe/stats`** — pure aggregation: counts by `category`, most-worn (top N by `wearCount`), total garment count. One or two `groupBy`/`orderBy` Prisma queries, no AI, no cross-module data.

## `GarmentResultHandler` (`garment:process`)

- **`onCompleted(tx, job, result)`**: validates `result` against `garmentProcessResultSchema`, updates the `Garment` row (`processedImageKey`, `thumbnailKey`, `primaryColor`/`secondaryColor`/`colorPalette`/`fabric`/`tags`/`category`/`style` from `classification` — **except** when `classification.confidence` is below a threshold, in which case `category`/`style` are left `null` for the user to set manually via `PATCH`), `status: READY`, `processedAt: now()`. If `result.detectedMeasurements` is present, upserts `GarmentMetadata`. Returns `{ entityId: garmentId }`.

  **Open question, not derivable from the docs:** `API_DESIGN.md`'s narrative says "confidence below threshold → API leaves category null for user confirmation" but never states the number. `0.6` is my proposed default (invented, not documented) — flagging this explicitly rather than silently baking in a number that reads as authoritative. Confirm or adjust before the implementation plan locks it in as a named constant.
- **`onFailed(tx, job, error)`**: updates `Garment` (`status: FAILED`, `errorMessage: error.message`). Returns `{ entityId: garmentId }`. `retryable` is informational only in this pass — BullMQ's own `attempts: 3` config already governs actual retries; the platform doesn't re-enqueue on top of that.

## Error handling

- New exceptions (`wardrobe.exceptions.ts`): `GarmentNotFoundException` (404, `GARMENT_NOT_FOUND`), `GarmentLimitExceededException` (400, `GARMENT_LIMIT_EXCEEDED`) — both reuse existing `API_DESIGN.md` §12b registry rows, no new codes. `JOB_QUEUE_LIMIT` (429) also already registered — reused directly, no new exception class needed beyond a thin wrapper matching the existing `HasErrorCode` pattern.
- `JobResultService` never throws on a malformed/duplicate/unknown-id result — per registry §4.3, callback returns 200 and `QueueEvents` acks regardless, logging is the only signal. A genuinely malformed body (fails `resultEnvelopeSchema` parse) in the **callback** path does 400 before reaching `JobResultService` at all (request-shape validation, distinct from the idempotency contract).

## Testing

- **Unit:** `wardrobe.service.spec.ts` (quota checks, create/list/get/patch/delete orchestration — mocked Prisma/Storage/Queue), `garment-result.handler.spec.ts` (completed/failed transitions, low-confidence-leaves-category-null case, measurement upsert), `job-result.service.spec.ts` (unknown jobId no-ops, already-terminal no-ops, dispatches to the right handler, transaction wraps both writes), `internal-callback.guard.spec.ts` (valid signature passes, wrong signature/expired timestamp/oversized body all rejected).
- **E2E (real Postgres + Redis, no live R2/worker):**
  - Upload → processing pipeline: `POST /wardrobe/garments` with a real small JPEG (reusing the storage module's own sanitizer, so this doubles as an integration check that `wardrobe` and `storage` compose correctly) → assert `202`, `Garment.status === 'PROCESSING'`.
  - `QueueEvents` round-trip: a test-local BullMQ `Worker` on the `garment` queue that immediately returns a canned `garmentProcessResultSchema`-shaped result wrapped in a result envelope; assert the real `QueueEvents` listener fires and the `Garment` row lands `READY` with the expected fields, without polling — `await` on the worker's own completion promise before asserting.
  - Callback round-trip: compute a real HMAC signature over a crafted result-envelope body, `POST /internal/jobs/:jobId/callback`, assert `200` and the same DB-side effects as the `QueueEvents` path.
  - Idempotency: fire the same result through both channels (or the same channel twice) and assert only one `garment.processed` event, no duplicate side effects, no error.
  - Delete: assert `storageService.deletePrefix` is called with the right prefix before the row disappears (spy on `StorageService`, don't need a real bucket for this one either).
