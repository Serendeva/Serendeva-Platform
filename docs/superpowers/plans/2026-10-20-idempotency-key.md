# Idempotency-Key Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let create-style POSTs accept an optional `Idempotency-Key` header so a retried request replays the first result instead of repeating the work.

**Architecture:** A per-route `IdempotencyInterceptor` (enabled by an `@Idempotent()` decorator) backed by an `IdempotencyService` that keeps a two-state record (`in_progress` / `done`) in Redis under `idem:{userId}:{key}`. A request fingerprint (method + url + canonical body + file hashes) detects key reuse with a different request.

**Tech Stack:** NestJS 11 interceptors, ioredis (`CacheService.client`), vitest + supertest, `node:crypto`.

**Spec:** `docs/superpowers/specs/2026-10-20-idempotency-key-design.md`

## Global Constraints

- Redis key `idem:{userId}:{key}`; `in_progress` TTL 120 s; `done` TTL 86400 s.
- Header `Idempotency-Key`, optional, `^[A-Za-z0-9_.:-]{8,128}$`, else 400 `VALIDATION_ERROR`.
- Codes: `IDEMPOTENCY_CONFLICT` (409), `IDEMPOTENCY_IN_PROGRESS` (409, `Retry-After: 1`).
- Only 2xx results are stored; a thrown error deletes the marker. Redis failure fails open (warn log).
- Replay response header `Idempotent-Replayed: true`. Status is not stored.
- No logging of bodies or keys' request data. Strict TS, no `any`, no `!`. Layering unchanged.
- Stage explicit paths only; never `.vibe-wise/`. Commit trailers: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01Bqjw3cfSGyNH5N6RRdTqbv`.

## Review Focus

- Two parallel requests with one key: exactly one handler run, the other gets `IDEMPOTENCY_IN_PROGRESS`.
- Same key, different uploaded photo (same text fields): conflict, not a replay (multer must run before the interceptor).
- Same key on a different endpoint or another user's token: never replays someone else's response.
- Handler throws (400/500): marker deleted, the key works on the next attempt.
- Redis outage: request still succeeds, no crash, no stuck marker.

---

## File Structure

- Create `apps/api/src/common/idempotency/idempotency.exceptions.ts` — two exception classes with codes.
- Create `apps/api/src/common/idempotency/idempotency.fingerprint.ts` — `canonicalJson`, `fingerprintRequest`, `parseIdempotencyKey`.
- Create `apps/api/src/common/idempotency/idempotency.service.ts` — Redis state machine.
- Create `apps/api/src/common/idempotency/idempotency.interceptor.ts` — wiring to a request.
- Create `apps/api/src/common/idempotency/idempotent.decorator.ts` — `@Idempotent()`.
- Create `apps/api/src/common/idempotency/idempotency.module.ts` — `@Global` module.
- Modify `apps/api/src/app.module.ts` (import module), the three controllers, docs.
- Tests under `apps/api/src/common/idempotency/__tests__/` and `apps/api/test/idempotency.e2e-spec.ts`.

### Task 1: Exceptions, fingerprint and key parsing

**Files:**
- Create: `apps/api/src/common/idempotency/idempotency.exceptions.ts`, `idempotency.fingerprint.ts`
- Test: `apps/api/src/common/idempotency/__tests__/idempotency.fingerprint.spec.ts`, `idempotency.exceptions.spec.ts`

**Interfaces:**
- Produces:
  - `class IdempotencyConflictException extends ConflictException implements HasErrorCode` (`code = 'IDEMPOTENCY_CONFLICT'`), `class IdempotencyInProgressException extends ConflictException implements HasErrorCode` (`code = 'IDEMPOTENCY_IN_PROGRESS'`).
  - `parseIdempotencyKey(header: string | string[] | undefined): string | undefined` — `undefined` when absent; throws `BadRequestException` when present and invalid (array, empty, bad charset, length outside 8–128).
  - `canonicalJson(value: unknown): string` — JSON with object keys sorted recursively; arrays keep order.
  - `fingerprintRequest(input: { method: string; url: string; body: unknown; files: readonly Buffer[] }): string` — hex sha256.
  - `collectUploadedBuffers(req: { file?: { buffer: Buffer }; files?: unknown }): Buffer[]` — handles `req.file`, `req.files` as array or `{field: File[]}` map, in a stable order (field name sorted, then position).

- [ ] **Step 1: Write failing tests.** Fingerprint: same body with keys in another order → equal; different value → different; different url, method or file bytes → different; two files swapped → different. `parseIdempotencyKey`: undefined → undefined; a UUID passes; `'short'`, 129 chars, `'has space!'`, `['a','b']`, `''` throw `BadRequestException`. Exceptions: status 409, `.code` values, `hasErrorCode()` true.
- [ ] **Step 2: Run** `pnpm --filter @serendeva/api exec vitest run src/common/idempotency` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both files per the Interfaces block.
- [ ] **Step 4: Run again** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): idempotency key parsing, request fingerprint and error codes`.

### Task 2: IdempotencyService

**Files:**
- Create: `apps/api/src/common/idempotency/idempotency.service.ts`
- Test: `apps/api/src/common/idempotency/__tests__/idempotency.service.spec.ts`

**Interfaces:**
- Consumes: `CacheService.client` (`set(key, value, 'EX', ttl, 'NX')`, `get`, `del`); Task 1 exceptions.
- Produces:
  - `type BeginResult = { kind: 'proceed' } | { kind: 'replay'; body: unknown }`
  - `IdempotencyService.begin(userId: string, key: string, fingerprint: string): Promise<BeginResult>` — SET NX the `in_progress` marker; on loss read the value: fingerprint differs → `IdempotencyConflictException`; `done` → `{ kind: 'replay', body }`; `in_progress` → `IdempotencyInProgressException`. If the value vanished between the failed NX and the read, retry the NX once, then throw `IdempotencyInProgressException`. An unparsable stored value is treated as absent (delete it, then retry once).
  - `complete(userId, key, fingerprint, body: unknown): Promise<void>` — SET `done` with 86400 s TTL; swallow + warn on Redis errors.
  - `abandon(userId, key): Promise<void>` — DEL; swallow + warn.
  - exported constants `IDEMPOTENCY_IN_PROGRESS_TTL_S = 120`, `IDEMPOTENCY_DONE_TTL_S = 86_400`, and `idempotencyRedisKey(userId, key)` = `idem:${userId}:${key}`.

- [ ] **Step 1: Write failing tests** with an in-memory fake Redis (`set` honouring NX and recording the TTL, `get`, `del`): first `begin` → proceed and stores `in_progress` with TTL 120; second `begin`, same fingerprint → `IdempotencyInProgressException`; after `complete`, `begin` → replay with the stored body, TTL 86400; different fingerprint (in either state) → conflict; `abandon` then `begin` → proceed; another user's identical key → proceed (separate namespace); key expired mid-call → retried NX proceeds; corrupt stored JSON → treated as absent; `complete`/`abandon` do not throw when the fake Redis throws.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the service (`@Injectable`, injects `CacheService`, `Logger` for warnings; never log body or key material beyond the fact of failure).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): redis-backed idempotency store`.

### Task 3: Interceptor, decorator, module (HTTP spec)

**Files:**
- Create: `idempotency.interceptor.ts`, `idempotent.decorator.ts`, `idempotency.module.ts`
- Modify: `apps/api/src/app.module.ts` (add `IdempotencyModule` to imports under "Infrastructure")
- Test: `apps/api/src/common/idempotency/__tests__/idempotency.http.spec.ts`

**Interfaces:**
- Consumes: Task 1 helpers, Task 2 `IdempotencyService`.
- Produces: `IdempotencyInterceptor implements NestInterceptor`; `Idempotent(): MethodDecorator` = `applyDecorators(UseInterceptors(IdempotencyInterceptor), ApiHeader({ name: 'Idempotency-Key', required: false, description: ... }), ApiConflictResponse({ description: 'IDEMPOTENCY_CONFLICT or IDEMPOTENCY_IN_PROGRESS' }))`; `IdempotencyModule` (`@Global`, provides and exports `IdempotencyService`).
- Behaviour: no header or no `req.user` → `next.handle()` untouched. Header present → `parseIdempotencyKey`, fingerprint from `req.method`, `req.originalUrl`, `req.body`, `collectUploadedBuffers(req)`, then `begin`. `Redis`/unknown errors from `begin` (anything that is not an `Idempotency*Exception`) → warn and run the handler without storage. `replay` → set `Idempotent-Replayed: true`, return `of(body)`. `in_progress` → set `Retry-After: 1` then rethrow. Handler success → `complete` with the raw return value (`undefined` stored as `null`), then emit it; handler error → `abandon`, rethrow. `catchError` sits before the `mergeMap(complete)` so a storage failure never abandons a finished request.

- [ ] **Step 1: Write failing HTTP spec** (supertest, stub controller with `@Idempotent() @Post('things')` returning `{ n: ++calls }` and a second route `@HttpCode(202)`, an in-memory fake of `IdempotencyService` is **not** used — use the real service over the Task 2 fake Redis provided as `CacheService`; fake guard as in `outfit.http.spec.ts`). Tests: no header → handler runs each time; same key twice → second response equals first, `calls === 1`, `Idempotent-Replayed: true`, envelope `{success:true,data}` on both; 202 route replays as 202; same key different body → 409 `IDEMPOTENCY_CONFLICT`; two concurrent requests (handler awaits a gate) → one 201, one 409 `IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 1`; handler throwing a 400 then the same key again → handler runs again; bad header → 400 `VALIDATION_ERROR`; user B with user A's key runs independently; fake Redis throwing on `set` → request succeeds, handler ran.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the three files and register the module.
- [ ] **Step 4: Run** `pnpm --filter @serendeva/api exec vitest run src/common/idempotency` — Expected: PASS. Mutation check: remove the `abandon` call and the "handler throws" test must fail; restore with an explicit edit (not `git checkout`).
- [ ] **Step 5: Commit** `feat(api): idempotency interceptor and @Idempotent decorator`.

### Task 4: Opt the routes in + real-stack e2e

**Files:**
- Modify: `modules/wardrobe/wardrobe.controller.ts` (`create`), `modules/avatar/avatar.controller.ts` (`create`), `modules/outfit/outfit.controller.ts` (`create`)
- Test: `apps/api/test/idempotency.e2e-spec.ts` (real Postgres + Redis; mirror the setup of `outfit.e2e-spec.ts`/`wardrobe.e2e-spec.ts`: throttler storage override, S3 `send` stubbed, `@e2e-idempotency.test` users cleaned in `afterEach`, also `DEL` the `idem:{userId}:*` keys)

**Interfaces:**
- Garment and avatar controllers use multer: place `@Idempotent()` **above** `@UseInterceptors(FileInterceptor(...))` (decorators apply bottom-up, so multer then runs first and the fingerprint sees the files). A comment above each states this.

- [ ] **Step 1: Write failing e2e tests:** (a) `POST /outfits` twice, same key and body → both 201, same outfit id, one `Outfit` row, second has `Idempotent-Replayed`; (b) same key, different `garmentIds` → 409 `IDEMPOTENCY_CONFLICT`; (c) `Promise.all` of two same-key outfit creates → outcomes are one 201 and one of {201 replay, 409 `IDEMPOTENCY_IN_PROGRESS`}, exactly one `Outfit` row; (d) a failing create (unknown garment, 4xx) then a corrected create with the same key → succeeds; (e) garment upload twice with one key → one `Garment` row and the same garment id; (f) same key, same text fields, a different JPEG → 409 `IDEMPOTENCY_CONFLICT`; (g) no header → two garments (behaviour unchanged).
- [ ] **Step 2: Run** `pnpm --filter @serendeva/api exec vitest run test/idempotency.e2e-spec.ts` — Expected: FAIL (no replay yet).
- [ ] **Step 3: Add `@Idempotent()`** to the three routes.
- [ ] **Step 4: Run** the e2e file — Expected: PASS. Mutation check: swap the order so `@Idempotent()` sits below the multer decorator; test (f) must fail. Restore with an explicit edit.
- [ ] **Step 5: Run the full API suite** `pnpm --filter @serendeva/api test`, plus `pnpm --filter @serendeva/api exec tsc --noEmit` and lint. Report any failure by name (known parallel-load e2e flakes: jobs listing, wardrobe BullMQ round trip, avatar — re-run in isolation).
- [ ] **Step 6: Commit** `feat(api): Idempotency-Key on garment upload, avatar create and outfit create`.

### Task 5: Docs and progress

**Files:**
- Modify: `docs/API_REFERENCE.md` (a general "Idempotency-Key" section near the conventions, per-route notes on the three routes, `IDEMPOTENCY_CONFLICT`/`IDEMPOTENCY_IN_PROGRESS` in the error table, the signed-URL replay limitation), `AGENTS/API_DESIGN.md` (error table row for `IDEMPOTENCY_IN_PROGRESS`), `AGENTS/CONTRACTS_AND_EVENTS.md` (§7 value shape), `PROGRESS.md` (changelog line; note the W2 item's remaining part is the Redis-backed throttler/per-route limits)
- Run: `graphify update .`

- [ ] **Step 1: Edit the docs** as listed.
- [ ] **Step 2: Run** `pnpm --filter @serendeva/api exec vitest run src/docs` (or the API-reference drift test file; locate with `grep -rl API_REFERENCE apps/api/src`) — Expected: PASS.
- [ ] **Step 3: Commit** `docs(api): document the Idempotency-Key header`.

### After the tasks

Final whole-branch review by an independent Opus reviewer (review-package script), one fix pass for Critical/Important, then push the branch, open the PR (≤ 2000 changed lines), wait for green CI, squash-merge, pull develop, update memory.
