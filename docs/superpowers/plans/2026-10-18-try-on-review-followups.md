# Try-On Review Follow-ups Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (RED → GREEN → commit). Steps use checkbox syntax.

**Goal:** Close the five minors deferred from the `POST /avatar/try-on` whole-branch review.

**Spec:** `docs/superpowers/plans/2026-10-18-avatar-try-on.md` (design decisions 3, 7, 12), `AGENTS/CONTRACTS_AND_EVENTS.md` §6 (R2 key scheme), `AGENTS/OPERATIONS_AND_RELIABILITY.md` §5.

Branch: `feature/SEV-13-try-on-review-followups` off `develop`.

## Design decisions

1. **Reaped jobs leave the queue.** `QueueService.removeJob(queue, jobId)` (best-effort; swallows "locked/already gone"). `failStaleJobs` selects the stale ids, fails them with a guarded `updateMany` (still active), then removes each from BullMQ so the CPU-only worker doesn't render discarded work. An already-running job can't be removed; its late result is ignored (terminal states are immutable).
2. **Worker keys must live under the job's own folder.** The handler only caches a result whose `previewKey`/`sceneKey`/`thumbnailKey` all start with `users/{userId}/outfits/{outfitId}/try-on/{jobId}/`; otherwise it skips the cache write (job still completes) and warns. Defense in depth against a buggy/compromised worker pointing a user at another user's objects.
3. **Staleness is measured from when the job actually started.** `QueueEventsListener` subscribes to BullMQ `active` and calls `JobResultService.markProcessing(jobId)` → `QUEUED|PROCESSING` → `PROCESSING`, `startedAt = now` (every attempt). Stale = `PROCESSING` with `startedAt` older than 15 min, **or** `QUEUED` with `queuedAt` older than 60 min. This also finally makes the `PROCESSING` status real for every queue (garment/avatar included; all existing active-job checks already use `QUEUED|PROCESSING`).
4. **Cache rows per option set.** `TryOnRender` unique key becomes `(userId, outfitId, output, pose)` (max 6 rows per outfit), so alternating PREVIEW/BOTH requests no longer evict each other. Migration deletes existing rows first (disposable cache) before adding the NOT NULL columns. Lookup and the handler's upsert use the requested options (handler reads them from the stored job payload).
5. **Distinct error for retry exhaustion.** `ConcurrentRequestsException` (503, code `SERVICE_UNAVAILABLE`, "retry shortly") replaces `JOB_QUEUE_LIMIT` when serialization retries run out, so contention is no longer reported as a quota breach.

## Review Focus
- A reaped QUEUED job disappears from BullMQ; a reaped job whose queue removal throws is still FAILED in the DB and the request succeeds (Task 1).
- A result with a key outside the job folder, or another user's prefix, writes nothing but completes the job (Task 2).
- A job waiting in the queue 20 min is NOT reaped; one that started 16 min ago is; a retried attempt resets the clock (Task 3).
- Old cache rows from before the migration cannot satisfy a request after it (Task 4 migration deletes them).
- Persistent contention → 503, never 429 (Task 5).

---

### Task 1: Remove reaped jobs from the queue
**Files:** modify `infrastructure/queue/queue.service.ts` (+ spec), `modules/avatar/try-on/try-on.service.ts` (+ spec).
- [ ] Failing tests: `QueueService.removeJob` removes a waiting job, returns without throwing when the job is missing or removal rejects; `TryOnService` selects stale ids, fails them with `status in active` guard, calls `removeJob('avatar', id)` for each, and still succeeds when removal rejects; no `updateMany`/`removeJob` call when nothing is stale.
- [ ] Implement; run `pnpm test --filter=@serendeva/api`; commit `fix(avatar): drop reaped try-on jobs from the queue`.

### Task 2: Validate worker-returned keys
**Files:** modify `modules/avatar/try-on/avatar-try-on-result.handler.ts` (+ spec); e2e `resultFor` uses the real user id.
- [ ] Failing tests: keys under `users/{u}/outfits/{o}/try-on/{job}/` cache; each key (preview/scene/thumbnail) outside the prefix, another user's prefix, another job's prefix, a `..` traversal → no write, job completes, warning logged; null scene/thumbnail allowed.
- [ ] Implement; commit `fix(avatar): only cache try-on keys inside the job's own folder`.

### Task 3: Real job start time
**Files:** modify `infrastructure/queue/job-result.service.ts` (+ spec: `markProcessing`), `modules/jobs/queue-events.listener.ts`, `avatar.config.ts`, `try-on.service.ts` (+ specs), e2e stale tests.
- [ ] Failing tests: `markProcessing` moves QUEUED→PROCESSING and refreshes `startedAt`, leaves terminal jobs untouched, no-ops for unknown ids; reaper where-clause is `OR [PROCESSING & startedAt<15min, QUEUED & queuedAt<60min]`; e2e: queued 20 min → not reaped; processing since 16 min → reaped.
- [ ] Implement; commit `feat(jobs): record when a queued job actually starts`.

### Task 4: Cache per option set
**Files:** `schema.prisma` + migration `try_on_render_per_options`, `try-on.service.ts`, `avatar-try-on-result.handler.ts` (+ specs), e2e, `DATABASE_SCHEMA.md`.
- [ ] Failing tests: lookup key is `(userId, outfitId, output, pose)`; two different option sets coexist and each is served; handler upserts by the payload's options; e2e: render BOTH then PREVIEW, request BOTH → 200 (not evicted).
- [ ] Migration: `DELETE FROM try_on_renders;` then add `output`/`pose` text columns, swap the unique index. Commit `feat(avatar): keep one cached try-on render per option set`.

### Task 5: Honest error on contention
**Files:** create `common/exceptions/concurrent-requests.exception.ts` (+ spec), modify `try-on.service.ts` (+ spec), `API_DESIGN.md`.
- [ ] Failing tests: exception is 503 with code `SERVICE_UNAVAILABLE`; exhausted retries throw it (not `JobQueueLimitException`). Commit `fix(avatar): report persistent contention as 503, not a quota breach`.

### Task 6: Docs, full verification, review
- [ ] Update `API_DESIGN.md` (stale rule, cache per option set, 503), `CONTRACTS_AND_EVENTS.md` (key rule, cache key), `OPERATIONS_AND_RELIABILITY.md`, `PROGRESS.md`; `graphify update .`.
- [ ] Full `pnpm typecheck/lint/build/test`; concurrency e2e stress ×10; merge into `develop`; push (one-time direct push authorised by Dimath).
