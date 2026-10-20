# Idempotency-Key — design

Date: 2026-10-20 · Owner: Dimath · Branch: `feature/SEV-21-idempotency-key`
Spec source: `AGENTS/API_DESIGN.md` §1 (Idempotency), `AGENTS/CONTRACTS_AND_EVENTS.md` §7 (`idem:{userId}:{key}`, 24 h).

## Why

Mobile networks drop responses, not just requests. A phone uploads a garment, the server accepts it, the
response is lost, the phone retries, and the user ends up with two garments, two quota slots and two AI
jobs. An optional `Idempotency-Key` header lets the client say "this is the same attempt" so the server
answers the retry with the first result instead of doing the work again.

## Goals

- Retry with the same key and the same request replays the first successful response (same body, same status).
- Same key with a different request fails with `409 IDEMPOTENCY_CONFLICT`.
- A retry that arrives while the first request is still running does not start a second run.
- A failed first attempt does not poison the key: the client can retry it.
- Opt-in per route with one decorator; routes without the header behave exactly as today.

## Non-goals

- No DB table, no status-polling endpoint. (Considered and deferred: Redis is already the store of record
  for BullMQ; a DB mirror is a Stage-2 hardening, not an MVP need.)
- `save` and `wear` are not opted in: they are already idempotent by their own rules.
- Replays are not extended past 24 h, and errors are not cached.

## Design

**Where it runs.** `IdempotencyInterceptor`, applied per route through an `@Idempotent()` decorator
(which also adds the Swagger header and 409 docs). Guards run before interceptors, so `JwtAuthGuard` has
set `req.user` and the throttler has already counted the request. Route interceptors sit *inside* the
global `TransformInterceptor`, so the interceptor sees and stores the controller's raw return value and a
replay is wrapped in the normal `{ success, data }` envelope exactly like a first response.

**Header.** `Idempotency-Key`, optional. Absent: pass through. Present but not matching
`^[A-Za-z0-9_.:-]{8,128}$` (a UUID is the intended value): `400 VALIDATION_ERROR`.

**Store.** One Redis key per attempt: `idem:{userId}:{key}` (per user, so keys never collide across
accounts and a key can't be used to probe another user's request). The value is JSON:

- `{ state: 'in_progress', fingerprint, token }` — written first with `SET NX EX 120`, so a crashed
  process cannot block a key for long. `token` is a random per-request id.
- `{ state: 'done', fingerprint, body }` — written when the handler succeeds, `EX 86400`. The status is not
  stored: Nest sets a route's fixed status (`@HttpCode`, or 201 for POST) before interceptors run and a
  replay does not change it, so a replay gets the same status for free. Routes whose status varies per call (`@Res({ passthrough })`) are
  not eligible for `@Idempotent()`.

**Fingerprint.** sha256 over method + path (with query) + canonical JSON of the body (keys sorted) +
the form field name and sha256 of every uploaded file's bytes. The same key on another endpoint or with another photo is a
different request. Interceptor order matters: the multer interceptor must run first so files exist.

**Flow.**

1. No header → run the handler.
2. `SET NX` the in-progress marker. Won → run the handler.
3. Lost → read the existing value:
   - fingerprint differs → `409 IDEMPOTENCY_CONFLICT`
   - `done` → replay `body`, with response header `Idempotent-Replayed: true`
   - `in_progress` → `409 IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 5` (not 1: every retry also spends the route's rate-limit budget, 5/min on avatar)
4. Handler succeeds (2xx) → overwrite with `done`. Handler throws → `DEL` the marker, rethrow (the error
   is not stored, the key is free again). Both writes are Lua compare-and-set / compare-and-delete on the
   request's token: a slow request whose marker expired cannot overwrite or delete the retry that took over.

**Redis down.** Fail open: every idempotency Redis call is raced against a 500 ms timeout (the shared
ioredis client queues commands forever when Redis is unreachable, so an error alone would never come),
then log a warning and run the handler without deduplication. Only a failure of the *claim* itself fails
open; once Redis has answered "this key is taken", a later read problem answers `IDEMPOTENCY_IN_PROGRESS`
instead of running a second copy. A claim that timed out may still land later, so the request keeps its
token and `complete` / `abandon` (queued behind it on the same connection) turn that marker into the
stored response or remove it. A closet app prefers
a rare duplicate to refusing every upload; the DB-level natural rules still apply where they exist.

## Routes opted in first

`POST /wardrobe/garments`, `POST /avatar`, `POST /outfits` (the create-style routes `API_DESIGN.md` names
that exist today). Adding another is one decorator.

## Known limitations (documented in `docs/API_REFERENCE.md`)

- A replayed body is the stored original. Signed image URLs inside it (1 h expiry) may have expired on a
  late replay: the client should re-`GET` the resource.
- If the in-progress marker expires while a slow first request is still running (> 120 s), a retry can
  start a second run (no request timeout is registered, uploads are exempt by design, and the R2 client has none). The
  per-request token keeps the two from corrupting each other's record, but the work still runs twice.
- If storing the response fails after the work succeeded (Redis error or timeout), the marker lingers:
  retries get `IDEMPOTENCY_IN_PROGRESS` for up to 120 s and then the work can run again.
- Error responses are not replayed; a retried failure is simply re-executed.

## Contract / docs touched

New error codes `IDEMPOTENCY_CONFLICT` (already in the design doc) and `IDEMPOTENCY_IN_PROGRESS` in the
API reference error table; per-route "Idempotency-Key" notes; `PROGRESS.md` W2 item. The cross-repo
contract is unchanged.

## Testing

Unit: service state machine (Redis stubbed with an in-memory map), fingerprint stability, header
validation. HTTP spec: interceptor with a stub controller (replay, conflict, in-progress, error frees
key, 2xx statuses preserved, envelope on replay). E2E against real Redis: garment upload twice with one
key creates one garment; same key + different photo → 409; two parallel requests → one run.
