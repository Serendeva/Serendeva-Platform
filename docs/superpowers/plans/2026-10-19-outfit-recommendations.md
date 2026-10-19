# Outfit Recommendations (PR A: daily suggestions) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `GET /outfits/suggestions/daily` queues an `outfit:recommend` run built from the caller's closet, stores the worker's result as real outfits, and tells the user (`job:completed` + `outfit:suggested`).

**Architecture:** A new `recommendation/` area inside `modules/outfit` holds the snapshot builder, the run service (cache → reaper → claim → quota → enqueue) and the `OutfitRecommendResultHandler`. The handler runs in `JobResultService`'s transaction, creates `Outfit` rows and rewrites `ProcessingJob.result` to the safe `{ outfitIds, modelVersion }`. The existing `job.ended` listener adds the `outfit:suggested` push. No contract field changes.

**Tech Stack:** NestJS, Prisma 7.8 (`updateManyAndReturn`), BullMQ via `QueueService`, Zod (`@serendeva/types`), Vitest + supertest + `socket.io-client` (e2e).

**Spec:** `docs/superpowers/specs/2026-10-19-outfit-recommendations-design.md` (read it first; decision numbers below refer to it).

Branch: `feature/SEV-19-outfit-recommendations` (off `develop`). Delivery: push → PR → merge when CI is green. After editing `packages/types`, run `pnpm --filter @serendeva/types build` (the API reads its `dist`).

## Global Constraints

- TypeScript strict; no `any`, no non-null `!`; explicit return types on public functions; `readonly` where possible; `const` objects instead of `enum`.
- controller → service → repository; controllers thin; Prisma only (raw SQL only inside migration files, with the `DATA_LIFECYCLE.md` §7 comment).
- Store R2 **keys** in the DB, never URLs; **no storage keys in the snapshot or any response**; never log body metrics, tokens or snapshots.
- Every new endpoint: Swagger decorators, `@UseGuards(JwtAuthGuard)`, rate limit, and a `docs/API_REFERENCE.md` entry (`apps/api/src/docs/__tests__/api-reference.spec.ts` fails otherwise).
- Job results idempotent; terminal states immutable. Names from `AGENTS/CONTRACTS_AND_EVENTS.md`. Conventional commits; stage explicit paths; PR ≤ 2000 changed lines (split the reaper out if exceeded). End commit messages with the `Co-Authored-By` and `Claude-Session` trailers.
- Verify with `pnpm --filter @serendeva/api typecheck`, `lint`, `exec vitest run` (e2e needs `docker compose up -d` Postgres+Redis).

## Review Focus

- A user with **no READY garments** gets `200 []` and starts no job and uses no quota.
- A worker result naming **another user's garment** (or an unknown id) never creates an item for it; an outfit left with < 2 items is dropped.
- **Two simultaneous `GET`s** start exactly one run and both get the same `jobId`.
- A **lost run** (QUEUED/PROCESSING > 10 min) is failed, announced and does not lock the user out.
- An **empty or schema-invalid result** completes the job with `outfitIds: []` (never stuck PROCESSING) and is served as a cached empty answer, not re-queued each open.
- A **replayed callback** creates no duplicate outfits and emits one push.

---

### Task 1: Schema, shared types, response fields

**Files:**
- Modify: `packages/database/prisma/schema.prisma` (`Outfit`: add `reasoning String?`, `modelVersion String?`, `requestType String?`)
- Create: migration via `pnpm --filter @serendeva/database exec prisma migrate dev --name outfit_recommendations`, then append the hand-written partial index to that migration's SQL
- Modify: `packages/types/src/outfit.ts` (`OutfitResponse` gains optional `reasoning`, `modelVersion`; add `dailySuggestionsQuerySchema`), `apps/api/src/modules/outfit/outfit-view.service.ts` (`OutfitRow`, `shape`), `OUTFIT_SELECT` in `outfit.service.ts`
- Test: `packages/types/src/__tests__/outfit.spec.ts`, `apps/api/src/modules/outfit/__tests__/outfit-view.service.spec.ts`

**Interfaces:**
- Produces: `dailySuggestionsQuerySchema = z.object({ refresh: booleanish.optional() }).strict()` and `type DailySuggestionsQuery`; `OutfitResponse.reasoning?: string | null`, `modelVersion?: string | null`.
- Partial index (hand-written, with the carve-out comment, like `processing_jobs_active_try_on_key`): `CREATE UNIQUE INDEX "processing_jobs_active_outfit_recommend_key" ON "processing_jobs" ("userId") WHERE "type" = 'outfit:recommend' AND "status" IN ('QUEUED', 'PROCESSING');`

- [ ] **Step 1: Write failing tests:** `dailySuggestionsQuerySchema` accepts `{}`, `{ refresh: 'true' }` → `true`, rejects unknown keys; the view includes `reasoning`/`modelVersion` when the row has them and omits them (undefined/null) otherwise; existing view tests still pass.
- [ ] **Step 2: Run them and see the new ones fail.**
- [ ] **Step 3: Implement** the schema change, migration + index, type additions, view/select changes.
- [ ] **Step 4: Run** `pnpm db:generate`, `pnpm --filter @serendeva/types build test`, the two specs; confirm the index exists (`\d processing_jobs` or a Prisma `$queryRaw` in a throwaway script, not committed).
- [ ] **Step 5: Commit** `feat(outfit): add suggestion columns and daily-suggestions query schema`.

### Task 2: Snapshot builder

**Files:**
- Create: `apps/api/src/modules/outfit/recommendation/recommendation.constants.ts` (`DAILY_RUN_QUOTA = 20`, `STALE_RUN_MS = 10 * 60 * 1000`, `SNAPSHOT_GARMENT_CAP = 200`, `RECENT_OUTFIT_DAYS = 14`, `MAX_RESULTS = 5`, `MIN_OUTFIT_ITEMS = 2`, `SUGGESTION_ENTITY_TYPE = 'suggestions'`, `DAILY_ENTITY_ID = 'DAILY'`, `utcDayStart(now: Date): Date`)
- Create: `recommendation/recommendation-input.service.ts`
- Test: `recommendation/__tests__/recommendation-input.service.spec.ts`

**Interfaces:**
- Produces: `RecommendationInputService.build(userId: string, now: Date): Promise<{ data: OutfitRecommendData; garmentCount: number }>`; `data` conforms to `outfitRecommendDataSchema` (validate in a test).
- Consumes: `PrismaService`.

- [ ] **Step 1: Failing tests** (Prisma faked, as other specs do): `data.requestType === 'DAILY'`, `date` is the UTC `YYYY-MM-DD`, `occasion`/`calendarEventId`/`weather` are `null`, `constraints = { includeVendorItems: false, budget: null, currency: 'USD', maxResults: 5 }`; `user` has only `id`, `skinTone` and `preferences` (from `UserPreference` keys `preferred_styles`, `disliked_colors`) — **assert no body-metric or photo field is ever read** (the fake rejects any `bodyMetrics`/`bodyPhoto` access); `garments` come only from `READY` garments of that user, capped at 200 (most recently worn/created first), each with `id`, `category`, `style`, `season`, `primaryColor`, `secondaryColor`, `colorPalette`, `fabric`, `tags`, `wearCount`, `lastWornAt`, `isFavorite` and **no key fields** (`JSON.stringify(data)` contains none of `originalImageKey`, `processedImageKey`, `thumbnailKey`); `recentOutfits` = `OutfitHistory` of the last 14 days as `{ outfitId, garmentIds, wornAt }`; no garments → `garmentCount: 0`.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement** with `select` (only the listed columns), no raw SQL.
- [ ] **Step 4: Run the spec; typecheck.**
- [ ] **Step 5: Commit** `feat(outfit): build the outfit recommendation snapshot`.

### Task 3: Result handler

**Files:**
- Create: `recommendation/outfit-recommend-result.handler.ts`
- Modify: `outfit.module.ts` (provider; import `QueueModule`; keep exporting `OutfitViewService`)
- Test: `recommendation/__tests__/outfit-recommend-result.handler.spec.ts`

**Interfaces:**
- Produces: `OutfitRecommendResultHandler implements JobResultHandler, OnModuleInit`, `jobType = JOB_TYPES.OUTFIT_RECOMMEND` (the `JOB_TYPES` entry whose value is `'outfit:recommend'`), self-registers like `GarmentResultHandler`.
- `onCompleted(tx, job, rawResult)` returns `{ entityId: job.entityId ?? DAILY_ENTITY_ID }`. `requestType` is derived from `job.entityId` (`'DAILY'`), which the API set, never from the worker.

- [ ] **Step 1: Failing tests:** valid result with 2 outfits → 2 `Outfit` rows (`isGenerated: true`, `isSaved: false`, `requestType: 'DAILY'`, `userId` = job's, `matchScore`, `occasion`, `source`, `reasoning`, `modelVersion`) each with its `OutfitItem`s; an item whose `garmentId` is not one of the user's `READY` garments (look up with one `findMany`) is dropped, an outfit left with < 2 items is dropped; items with `catalogItemId` are dropped (closet-only); `ProcessingJob.result` is rewritten to exactly `{ outfitIds, modelVersion }`; schema-invalid result → no rows, `result` = `{ outfitIds: [], modelVersion: 'unknown' }`, an error is logged with the job id, **nothing is thrown**; zero valid outfits → same empty result; job with `userId === null` → empty result; `onFailed` creates nothing and returns the entityId; a second `onCompleted` for the same job is not reachable (terminal guard) — assert the handler itself makes no assumption beyond one call.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement** using `outfitRecommendResultSchema.safeParse`, `tx.outfit.create` with nested `items.create`, then `tx.processingJob.update` for `result`.
- [ ] **Step 4: Run the spec + typecheck; run the existing queue/job specs.**
- [ ] **Step 5: Commit** `feat(outfit): persist outfit:recommend results as outfits`.

### Task 4: Client-safe job view and `outfit:suggested` push

**Files:**
- Modify: `apps/api/src/modules/jobs/job-view.service.ts` (projector for `JOB_TYPES.OUTFIT_RECOMMEND`; extend `JobResultView`), `apps/api/src/modules/notification/realtime/job-events.listener.ts`
- Test: `jobs/__tests__/job-view.service.spec.ts`, `notification/realtime/__tests__/job-events.listener.spec.ts`

**Interfaces:**
- View: a COMPLETED `outfit:recommend` job with stored result `{ outfitIds: string[], modelVersion }` projects to `{ outfitIds }`; any other shape (including a raw worker result with `outfits`/`reasoning`) projects to `null`.
- Listener: after emitting `job:completed`, if `job.type === 'outfit:recommend'` and `result.outfitIds` is non-empty, emit `WS_EVENTS.OUTFIT_SUGGESTED` `{ outfitIds, requestType: job.entityId === 'DAILY' ? 'DAILY' : 'EVENT' }` via `RealtimeEmitterService`; empty list or FAILED → no `outfit:suggested`.

- [ ] **Step 1: Failing tests** for the cases above, including "raw worker result is never projected".
- [ ] **Step 2–4:** run (fail), implement, run (pass) + the whole `jobs` and `notification` folders.
- [ ] **Step 5: Commit** `feat(realtime): push outfit:suggested and expose outfit ids on the job view`.

### Task 5: Recommendation run service

**Files:**
- Create: `recommendation/recommendation.service.ts`; add `RecommendationQuotaExceededException` (HTTP 429, `code = 'RATE_LIMIT_EXCEEDED'`, per `OPERATIONS_AND_RELIABILITY.md`) to `outfit/exceptions/outfit.exceptions.ts`
- Modify: `outfit.module.ts` (provider)
- Test: `recommendation/__tests__/recommendation.service.spec.ts`

**Interfaces:**
- Produces: `RecommendationService.getDaily(userId: string, options: { refresh: boolean }, traceId: string, now?: Date): Promise<DailySuggestionsResult>` with `type DailySuggestionsResult = { kind: 'ready'; outfits: OutfitResponse[] } | { kind: 'queued'; jobId: string }`.
- Consumes: `RecommendationInputService.build`, `QueueService.enqueue(QUEUE_NAMES.OUTFIT, JOB_TYPES.OUTFIT_RECOMMEND, jobId, traceId, userId, data)` / `removeJob`, `OutfitViewService.toResponses`, `EventEmitter2` + `JOB_ENDED_EVENT`, `PrismaService`.
- Order of work (spec decisions 3, 5, 6): (1) zero READY garments → `ready []`; (2) reap stale runs (`updateManyAndReturn` on this user's `outfit:recommend` jobs `QUEUED`/`PROCESSING` older than `STALE_RUN_MS` → `FAILED`/`TIMED_OUT`, `job.ended` per returned row, `removeJob`; mirror `TryOnService.failStaleJobs`, extract a shared helper only if it stays small); (3) unless `refresh`: latest `COMPLETED` DAILY run with `completedAt >= utcDayStart(now)` → load its `result.outfitIds` owner-scoped (`where: { userId, id: { in } }`) ordered by `matchScore` desc, `kind: 'ready'` (an empty list is valid); (4) an active run exists → `queued` with its id; (5) quota: count the user's `outfit:recommend` jobs with `queuedAt >= utcDayStart(now)` whose `errorCode` is not `ENQUEUE_FAILED`; `>= DAILY_RUN_QUOTA` → throw `RecommendationQuotaExceededException`; (6) build snapshot; create the `ProcessingJob` (`entityType: SUGGESTION_ENTITY_TYPE`, `entityId: DAILY_ENTITY_ID`, `payload: data`, `inputHash` = sha256 of the JSON) then enqueue; a Prisma `P2002` on create means a concurrent run started → return that run's id; an enqueue failure marks the job `FAILED`/`ENQUEUE_FAILED` (never announced) and rethrows.

- [ ] **Step 1: Failing tests** (faked Prisma/queue/events), one per numbered rule above plus: `refresh` skips (3) but not (4); a stale job id is announced exactly once and removed from the queue; a `job.ended` listener that throws does not fail the request; the quota excludes `ENQUEUE_FAILED`; P2002 returns the existing run.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement** as specified (reuse the try-on `createJob`/`enqueueOrFail` shape; keep the file focused, split helpers if it passes ~250 lines).
- [ ] **Step 4: Run the spec + typecheck + lint.**
- [ ] **Step 5: Commit** `feat(outfit): queue daily outfit suggestions with caching, quota and reaper`.

### Task 6: HTTP endpoint

**Files:**
- Modify: `outfit.controller.ts` (new `GET suggestions/daily`, declared **before** `@Get(':id')` so `:id` does not capture it), create `outfit/dto/daily-suggestions-query.dto.ts` (class-validator/`nestjs-zod` DTO following `outfit-list-query.dto.ts`)
- Modify: `docs/API_REFERENCE.md` (new `### \`GET /outfits/suggestions/daily\` 🔒` under §6; error table: `RATE_LIMIT_EXCEEDED` 429; note the 200/202 split and `?refresh=true`)
- Test: `outfit/__tests__/outfit.http.spec.ts`, `src/docs/__tests__/api-reference.spec.ts` (must pass)

**Interfaces:** `@Throttle({ default: { limit: 20, ttl: 60_000 } })`; `@HttpCode(HttpStatus.ACCEPTED)` with `@Res({ passthrough: true })` and `res.status(200)` for `ready`, exactly like `POST /avatar/try-on` in `avatar.controller.ts`; `queued` → `202 { jobId }`; `ready` → `200` with `data: OutfitResponse[]`.

- [ ] **Step 1: Failing HTTP tests:** 401 without a token; 200 + `data` array when `ready`; 202 + `{ jobId }` when `queued`; `?refresh=true` is passed through as `true`; `?bogus=1` → 400; `GET /outfits/suggestions/daily` is not captured by `:id`; 429 body has `error.code === 'RATE_LIMIT_EXCEEDED'`.
- [ ] **Step 2–4:** run (fail), implement, run (pass) including the API-reference drift test.
- [ ] **Step 5: Commit** `feat(outfit): add GET /outfits/suggestions/daily`.

### Task 7: End-to-end round trip

**Files:** Create `apps/api/test/outfit-recommend.e2e-spec.ts` (setup copied from `jobs.e2e-spec.ts`; reuse the signed-callback construction from it and the real-socket helpers from `realtime.e2e-spec.ts`; remove queued BullMQ jobs in `afterAll`).

- [ ] **Step 1: Failing e2e cases:** (a) user with 3 `READY` garments: `GET` → `202 { jobId }`; the stored job payload validates against `outfitRecommendDataSchema` and contains no `*Key` field; (b) signed callback with a result of 2 outfits, one naming another user's garment → job `COMPLETED`, `GET /jobs/:id` result is exactly `{ outfitIds }`, only the fully valid outfit exists, the other is dropped; `GET` again → `200` with that outfit (`isGenerated: true`, `isSaved: false`, signed URLs, no keys, `reasoning` present); (c) a connected socket receives `job:completed` and `outfit:suggested` for the owner and **nothing for a second user**; (d) replaying the callback creates no extra outfit and no second push; (e) two simultaneous `GET`s return the same `jobId`; (f) a user with no READY garments: `200 []`, no `ProcessingJob` row; (g) an empty worker result is cached: the next `GET` is `200 []`, no new job; `?refresh=true` starts a new run; (h) a run seeded as `QUEUED` 11 minutes ago is failed and replaced on the next `GET`, and its owner's socket receives `job:failed`; (i) the 21st run of the day is `429 RATE_LIMIT_EXCEEDED`; (j) another user's `GET` never sees this user's outfits.
- [ ] **Step 2: Run, see failures; implement any gap they expose.**
- [ ] **Step 3: Mutation-check** the three riskiest guarantees (drop-foreign-garment filter, owner scoping of the outfit load, the strict unique index) by sabotaging each and confirming exactly its test fails; restore with `git diff`-safe edits, not `git checkout` on files with uncommitted work.
- [ ] **Step 4: Run the full API suite, typecheck, lint, prettier.**
- [ ] **Step 5: Commit** `test(outfit): cover the daily suggestions round trip end to end`.

### Task 8: Docs, review, PR

- [ ] Update `AGENTS/CONTRACTS_AND_EVENTS.md` §5.3 (`outfit:suggested` is now live for `DAILY`), `PROGRESS.md` (tick items, dated changelog), `docs/API_REFERENCE.md` §7 (job result view for `outfit:recommend`) and the stale "no `outfit:recommend` contract" line; keep known limitations (UTC day, no closet-change invalidation, weather `null`).
- [ ] Independent Opus review of the branch (use the previous review prompt's eight areas, adapted: cross-user leakage in the outfit load, snapshot data exposure, exactly-once, stuck-job paths, quota/idempotency, migration safety); fix Critical/Important.
- [ ] Push, open the PR into `develop` (template filled), wait for green CI, squash-merge. Do not include `.vibe-wise/`, README or mobile changes.
- [ ] Tell Umaya (owner), Chamath (exact snapshot shape; `weather: null`; empty `preferences`/`recentOutfits` possible), Malan/Aditha (200/202 contract) — post on issue #26 or the team channel.
