# Job Status Endpoints (`GET /jobs`, `GET /jobs/:jobId`) Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (RED → GREEN → commit). Steps use checkbox syntax.

**Goal:** Let a signed-in user read the state and (client-safe) result of their own async jobs, and reconcile missed WebSocket events via `GET /jobs?status=active`.

**Architecture:** A `JobsService` (owner-scoped Prisma queries) and a `JobViewService` (turns a `ProcessingJob` row into a client-safe `JobResponse`: per-type result projection, signed URLs, sanitized errors) in `JobsModule`, behind a thin `JobStatusController` at `/api/v1/jobs`. `JobViewService` is exported so the future Socket.io gateway emits **the same** projection for `job:completed`.

**Tech Stack:** NestJS, Prisma, Zod + nestjs-zod, Vitest, real Postgres/Redis e2e.

**Spec:** `AGENTS/API_DESIGN.md` §10 (Job Status Endpoints), §11 (reconnect contract), §12 (`JOB_NOT_FOUND` 404); `AGENTS/CONTRACTS_AND_EVENTS.md` §4.3, §5; `AGENTS/SECURITY.md` (keys never exposed raw; IDOR → 404); `AGENTS/DATA_LIFECYCLE.md` §3 (job rows pruned after 30 days).

Branch: `feature/SEV-14-jobs-status-endpoints` off `develop`. Delivery: push branch → PR to `develop` → merge (no direct push).

## Design decisions (spec gaps — my calls)

1. **Never expose the stored row.** `payload` (R2 keys, body measurements, garment data), `inputHash`, `contractVersion`, `traceId`, `attempts`, raw `result` and raw `errorMessage` are never returned. Response fields: `id, type, status, progress, entityId, entityType, result, error, queuedAt, startedAt, completedAt`.
2. **Result is a deny-by-default projection per job type.** Registered: `garment:process` → `{ garmentId, category, primaryColor }`; `avatar:generate` → `{ avatarId }`; `avatar:render-try-on` → `{ avatarId, outfitId, previewUrl, sceneUrl, thumbnailUrl }` with URLs signed from the stored keys **only if every key lies inside the job's own R2 folder** (reusing the handler's check, extracted to one shared helper). Any other job type, an unparseable stored result, or a non-COMPLETED job → `result: null`. New job types opt in explicitly; forgetting is safe.
3. **`progress` is coarse and honest:** `100` for terminal jobs, `0` otherwise. Worker progress (`job:progress`) is not persisted anywhere yet; the field exists so the contract does not change when it is.
4. **Errors are sanitized:** `error: { code, message }` for FAILED jobs. Platform-generated codes (`WORKER_FAILED`, `TIMED_OUT`, `ENQUEUE_FAILED`) get a fixed generic message (their stored text can carry BullMQ stack/infrastructure detail); any other code is a worker domain code whose message is written for users (OPERATIONS §3) and is passed through, capped at 300 chars.
5. **List:** `GET /jobs` — `status` = `active` (QUEUED+PROCESSING) or one of `QUEUED|PROCESSING|COMPLETED|FAILED`, optional `type` (must be a registry job type), `page`/`pageSize` (default 20, max 100), newest `queuedAt` first (ties by `id`). Always scoped `userId = caller`; rows with a null owner are never visible.
6. **IDOR:** another user's or an unknown/malformed id → `404 JOB_NOT_FOUND`, identical body (no enumeration).
7. **No new rate limits** beyond the global default (reads: 100/min).
8. Out of scope: the Socket.io gateway (next plan; will call `JobViewService`), persisting progress, `DELETE /jobs`.

## Global Constraints
- TypeScript strict; no `any`/`!`; explicit return types; `readonly`; const objects not enums.
- Controller thin → service → `PrismaService`, `select` only needed columns; Zod DTO + Swagger + `JwtAuthGuard` + `@ApiBearerAuth`.
- Response envelope added by the global interceptor; lists use `paginated(items, meta)` with `buildPaginationMeta`.
- Conventional Commits; PR ≤ 2000 lines; stage explicit paths only.

## Review Focus
- A user must never receive another user's job, nor any R2 key, measurement or payload field, in any response (Tasks 3–6).
- A COMPLETED try-on whose stored keys point outside its folder returns `result: null`, never signed URLs (Task 3).
- `status=active` returns exactly QUEUED+PROCESSING for the caller only; pagination bounds clamp at 100 (Tasks 4, 6).
- FAILED jobs created by the platform never leak stack traces/infra detail (Task 3).
- Unknown job types (including future ones) never leak their raw result (Task 3).

---

### Task 1: Shared types
**Files:** create `packages/types/src/jobs.ts`, `__tests__/jobs.spec.ts`; export from `index.ts`.
**Interfaces:** `JOB_STATUS_FILTER = ['active','QUEUED','PROCESSING','COMPLETED','FAILED'] as const`; `jobListQuerySchema = paginationQuerySchema.extend({ status: z.enum(JOB_STATUS_FILTER).optional(), type: z.enum(<JOB_TYPES values>).optional() }).strict()` / `JobListQuery`; `interface JobError { readonly code: string; readonly message: string }`; `type JobResultView = Record<string, string | number | boolean | null>`; `interface JobResponse { readonly id; type: JobType; status: JobStatus; progress: number; entityId: string | null; entityType: string | null; result: JobResultView | null; error: JobError | null; queuedAt: string; startedAt: string | null; completedAt: string | null }`.
- [ ] Failing tests: defaults (page 1, pageSize 20); rejects `pageSize=101`, `page=0`, unknown status (`DONE`), unknown type, unknown keys; accepts `active` and each status; accepts every registry job type.
- [ ] Implement; types tests/typecheck/lint/build; commit `feat(types): add job status response and list query types`.

### Task 2: Extract the shared try-on key-folder helper
**Files:** create `modules/avatar/try-on/try-on-keys.ts` (+ spec); modify `avatar-try-on-result.handler.ts` to import it.
**Interfaces:** `tryOnJobFolder(userId, outfitId, jobId): string`; `keysInsideTryOnFolder(folder: string, keys: readonly (string | null)[]): boolean` (every non-null key starts with `folder` and contains no `..`).
- [ ] Failing tests for the helper (inside, null allowed, other user/outfit/job, lookalike prefix `job_10`, traversal, URL). Handler's existing tests must stay green (pure refactor). Commit `refactor(avatar): share the try-on key folder check`.

### Task 3: `JobViewService` (projection)
**Files:** create `modules/jobs/job-view.service.ts`, `__tests__/job-view.service.spec.ts`.
**Interfaces:** `JobViewService.toResponse(row: JobRow): Promise<JobResponse>` where `JobRow = { id; type; status; entityId; entityType; userId; result: unknown; errorCode; errorMessage; queuedAt: Date; startedAt: Date|null; completedAt: Date|null }`; constructor `(storage: StorageService)`.
- [ ] Failing tests: base fields mapped to ISO strings; progress 0 for QUEUED/PROCESSING, 100 for terminal; garment result projected (only `garmentId, category, primaryColor`); avatar result `{ avatarId }`; try-on result signs preview/scene/thumbnail (null → null) and returns `result: null` when any key is outside the folder or the stored result fails its Zod schema; unknown type (`body:measure`) with a stored result → `result: null`; non-COMPLETED → `result: null` even if a result is stored; FAILED with `WORKER_FAILED`/`TIMED_OUT`/`ENQUEUE_FAILED` → generic message (stack text in `errorMessage` absent from output); FAILED with worker code `LANDMARKS_NOT_FOUND` → worker message, truncated to 300; FAILED with no code → `{ code: 'UNKNOWN', generic }`; the output never contains any of `payload|inputHash|traceId|contractVersion|attempts|errorMessage` keys (assert via `Object.keys`).
- [ ] Implement with a typed projector registry (`Partial<Record<JobType, (row, ctx) => Promise<JobResultView|null>>>`). Commit `feat(jobs): project jobs to a client-safe view`.

### Task 4: `JobsService` (owner-scoped queries)
**Files:** create `modules/jobs/jobs.service.ts`, `exceptions/jobs.exceptions.ts` (`JobNotFoundException` 404 `JOB_NOT_FOUND`), specs.
**Interfaces:** `JobsService.get(userId, jobId): Promise<JobResponse>`; `JobsService.list(userId, query: JobListQuery): Promise<{ items: JobResponse[]; meta: PaginationMeta }>`.
- [ ] Failing tests: `get` queries `{ id, userId }`, missing → `JobNotFoundException`; `list` where-clause: `userId`, `status: { in: ['QUEUED','PROCESSING'] }` for `active`, exact status otherwise, `type` filter, `orderBy [{queuedAt:'desc'},{id:'desc'}]`, `skip/take` from page/pageSize, count uses the same where, meta via `buildPaginationMeta`; never selects `payload`/`inputHash`.
- [ ] Implement with explicit `select`. Commit `feat(jobs): add owner-scoped job queries`.

### Task 5: Controller, DTO, module wiring
**Files:** create `modules/jobs/job-status.controller.ts`, `dto/job-list-query.dto.ts`, `__tests__/job-status.http.spec.ts`; modify `jobs.module.ts` (providers `JobsService`, `JobViewService`; export `JobViewService`).
- [ ] Failing HTTP tests (fake guard/services as in `user.http.spec.ts`): 401 without token on both routes; `GET /jobs?pageSize=500` → 400; unknown status → 400; list envelope with `meta.pagination`; `GET /jobs/:id` 200; `JOB_NOT_FOUND` 404 envelope; Swagger lists `/api/v1/jobs` and `/api/v1/jobs/{jobId}` with bearer security.
- [ ] Implement; ensure the existing `internal/jobs` route is untouched (separate controller, global-prefix exclusion unchanged). Commit `feat(jobs): add GET /jobs and GET /jobs/:jobId`.

### Task 6: End-to-end
**Files:** create `apps/api/test/jobs.e2e-spec.ts` (bootstrap/cleanup as in `avatar-try-on.e2e-spec.ts`, domain `@e2e-jobs.test`).
- [ ] Cases: seed jobs directly (QUEUED garment job with a payload containing a fake body-measure and R2 keys; COMPLETED try-on with in-folder keys; COMPLETED try-on with out-of-folder keys; FAILED `WORKER_FAILED` with a stack-trace `errorMessage`; FAILED `LANDMARKS_NOT_FOUND`): list/`status=active` return only the caller's, newest first, paginated; **response bodies of every route never contain** `payload`, `users/`, the measurement value, the stack text; try-on signed URLs present only for in-folder; another user's job id and a nonsense id both → identical 404 bodies; 401 unauthenticated; an end-to-end flow through `POST /avatar/try-on` → signed callback → `GET /jobs/:id` shows COMPLETED with URLs.
- [ ] Full `pnpm typecheck/lint/build/test`; commit `test(jobs): add job status e2e coverage`.

### Task 7: Docs, review, PR
- [ ] Update `API_DESIGN.md` §10 (fields, projections, sanitized errors, filters, coarse progress), `CONTRACTS_AND_EVENTS.md` §5 note (gateway reuses `JobViewService`), `PROGRESS.md` (tick follow-up, changelog), `graphify update .`.
- [ ] Fresh Opus whole-branch review → fix Critical/Important; push branch; `gh pr create --base develop`; merge when green.
