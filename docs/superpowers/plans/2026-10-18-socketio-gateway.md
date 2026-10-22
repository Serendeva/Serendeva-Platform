# Socket.io Realtime Gateway Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (RED → GREEN → commit). Steps use checkbox syntax.

**Goal:** Push `job:completed` / `job:failed` to the owning user over an authenticated Socket.io connection, as `CONTRACTS_AND_EVENTS.md` §5 specifies and the mobile client already expects. The WebSocket is a *hint*; `GET /jobs?status=active` stays the source of truth.

**Architecture:** `JobResultService` (the single place a job reaches a terminal state) emits one internal `job.ended` event per real transition. A `JobEventsListener` loads the owner's job through `JobsService` (the **same client-safe projection** `GET /jobs/:id` uses — never raw results) and hands the payload to `RealtimeEmitterService`, which emits to the Socket.io room `user:{userId}`. `RealtimeGateway` authenticates the handshake (access JWT in `auth.token`), joins the room, caps concurrent sockets per user and disconnects each socket when its token expires so it must re-authenticate. All code lives in the existing `NotificationModule`.

**Tech Stack:** NestJS `@nestjs/websockets` + `@nestjs/platform-socket.io` + `socket.io` 4.8 (matches the mobile `socket.io-client` 4.8.4), `@nestjs/jwt`, `@nestjs/event-emitter`, Zod, Vitest, real `socket.io-client` in e2e.

**Spec:** `AGENTS/CONTRACTS_AND_EVENTS.md` §5 (WebSocket Contract), `AGENTS/API_DESIGN.md` §11, `AGENTS/SECURITY.md`; mobile expectations in `apps/mobile/src/core/infrastructure/realtime/` (handshake `auth` callback, refusal code 4401, events table).

Branch: `feature/SEV-18-socketio-gateway` off `develop`. Delivery: push → PR → merge.

## Design decisions (spec gaps — my calls)

1. **Events emitted now:** `job:completed`, `job:failed`. `job:progress` has no source (worker progress is not persisted); `outfit:suggested` and `notification` have no producer yet. Their payload schemas are defined and a typed `RealtimeEmitterService.emitToUser()` exists, so producers add one call later — but nothing emits them today (documented).
2. **Payloads come from the job view.** `job:completed { jobId, type, entityId, result }` with `result` = the per-type safe projection (signed URLs, ids), `job:failed { jobId, type, entityId, error: { code, message } }` with the sanitized error. Never the stored result.
3. **One emit per transition, from one place.** `JobResultService.handle` emits `job.ended { jobId, userId }` after commit only when *its* transition won (terminal states are immutable → duplicates and the two delivery channels cannot double-fire). `TryOnService`'s stale-job reaper (which fails jobs itself) emits the same event, so a stuck spinner gets its `job:failed`. Other API-side aborts (attempt aborted / enqueue failed) are request failures the client already saw: no event.
4. **Handshake auth:** access token **only** in `socket.handshake.auth.token` (never URL/query, never headers), verified with the access secret, `type === 'access'`. Missing/invalid/expired/refresh-type → connection refused with an error whose `data.code === 4401` and message `Unauthorized` (what the mobile client checks). Mirrors the HTTP strategy: no DB lookup (a deactivated account's token works until expiry, same as REST).
5. **Re-authentication on expiry:** each socket is disconnected (server-initiated) when its token expires; the client then reconnects, presenting a fresh token via its `auth` callback. (Mobile gets a matching fix: reconnect on `io server disconnect`.)
6. **Rooms and fan-out:** on connect the socket joins `user:{userId}`; all user-scoped emits target that room only. Clients have **no** inbound events (any client message is ignored; `maxHttpBufferSize` 1 KB).
7. **Connection cap:** at most 5 live sockets per user; a 6th connection disconnects the user's *oldest* socket (reconnect storms self-heal, one account cannot hold unbounded sockets).
8. **Transport/CORS:** WebSocket transport only; CORS origins = the same `WEB_ORIGIN` / `MOBILE_ORIGIN` as HTTP (native mobile sends no Origin and is unaffected). Socket.io lives at the server root (`/socket.io`), not under `/api/v1`.
9. **Single-instance MVP:** rooms are in-memory. Multi-instance needs the Redis adapter (documented, not built).
10. **Shared payload schemas** in `@serendeva/types/realtime.ts` (platform-only, **not** in `contracts.ts` → no contract version change). Mobile imports them instead of its duplicated copy (issue #26).

## Global Constraints
TypeScript strict, no `any`/`!`, explicit return types, Zod for shared shapes, controllers/gateways thin, conventional commits, PR ≤ 2000 lines, explicit-path staging, `docs/API_REFERENCE.md` updated.

## Review Focus
- A socket never receives another user's events; a refused handshake never joins a room (Tasks 3, 4, 7).
- An expired or wrong-type token cannot stay connected (Tasks 3, 4, 7).
- A duplicate/replayed result delivery emits exactly one event (Tasks 5, 6, 7).
- Payloads contain no raw R2 keys, payload fields or internal error text (Task 5, 7).
- The 6th connection evicts the oldest, not the newest (Task 4).
- A failing/absent client never affects job processing (emit errors are swallowed and logged) (Task 5).

---

### Task 1: Shared realtime payload schemas
**Files:** `packages/types/src/realtime.ts`, `__tests__/realtime.spec.ts`, export from `index.ts`.
- [ ] Failing tests: valid/invalid payloads for `wsJobProgressSchema {jobId,type,progress 0–100,message?}`, `wsJobFailedSchema {jobId,type,entityId nullable,error{code,message}}`, `wsOutfitSuggestedSchema {outfitIds[],requestType}`, `wsNotificationSchema {id,title,body,action?{type,targetId}}`; reuse of the existing `wsJobCompletedSchema`; `WsEventPayloads` maps every `WS_EVENTS` name (a drift test over `Object.values(WS_EVENTS)`); `WS_AUTH_REFUSED_CODE = 4401`; `isRealtimeEventPayload(event, value)`.
- [ ] Implement; commit `feat(types): add realtime event payload schemas`.

### Task 2: Dependencies, adapter, bootstrap
**Files:** `apps/api/package.json` (+lockfile), `apps/api/src/modules/notification/realtime/socket-io.adapter.ts` (+spec), `main.ts`.
- [ ] `pnpm --filter @serendeva/api add @nestjs/websockets@<nest major> @nestjs/platform-socket.io@<nest major> socket.io@^4.8`, dev: `socket.io-client@^4.8` (e2e).
- [ ] Failing tests: the adapter builds server options with the configured CORS origins, `transports: ['websocket']`, `serveClient: false`, `maxHttpBufferSize: 1024`; origins come from config/env, default to the HTTP CORS list.
- [ ] Implement `SocketIoAdapter extends IoAdapter`; `app.useWebSocketAdapter(...)` in `main.ts`; commit `feat(api): add Socket.io adapter and dependencies`.

### Task 3: Handshake authentication
**Files:** `realtime/realtime-auth.service.ts` (+spec).
**Interfaces:** `RealtimeAuthService.authenticate(handshakeAuth: unknown): { userId: string; expiresAtMs: number }` — throws `RealtimeUnauthorizedException` (carries `data: { code: 4401 }`).
- [ ] Failing tests: valid access token OK; missing `auth`, non-object `auth`, missing/empty/non-string `token`, garbage, wrong signature, expired, `type: 'refresh'`, token with no `sub`, token whose `exp` is absent → all refused; `expiresAtMs` equals `exp*1000`; token passed in a non-`auth` place is never read.
- [ ] Implement with `JwtService.verify` (access secret); commit `feat(realtime): authenticate Socket.io handshakes`.

### Task 4: Gateway (rooms, cap, expiry)
**Files:** `realtime/realtime.gateway.ts` (+spec with fake server/sockets), `notification.module.ts`.
- [ ] Failing tests: handshake middleware refuses with 4401 data and joins nothing; an accepted socket joins exactly `user:{id}` and stores `data.userId`; a timer disconnects it at token expiry and is cleared on disconnect (no leaked timers); the 6th socket of a user evicts the oldest; inbound events are not handled; `afterInit` registers the middleware once.
- [ ] Implement; commit `feat(realtime): add Socket.io gateway with per-user rooms`.

### Task 5: Emitter + job event listener
**Files:** `realtime/realtime-emitter.service.ts`, `realtime/job-events.listener.ts` (+specs), `jobs.module.ts` exports `JobsService`.
**Interfaces:** `RealtimeEmitterService.emitToUser<E extends WsEvent>(userId, event: E, payload: WsEventPayloads[E]): void` (validates against the schema in dev/test, swallows+logs emit errors); `JobEventsListener.onJobEnded({ jobId, userId })` (`@OnEvent('job.ended')`).
- [ ] Failing tests: COMPLETED → `job:completed` with the projected result to `user:{userId}` only; FAILED → `job:failed` with sanitized error; non-terminal or unknown job → nothing; an unknown/ownerless job → nothing; `JobsService` or emit throwing → logged, never rethrown; payload never contains `payload`/keys/raw error text.
- [ ] Implement; commit `feat(realtime): push job results to the owning user`.

### Task 6: Emit `job.ended`
**Files:** `infrastructure/queue/job-result.service.ts`, `modules/avatar/try-on/try-on.service.ts` (+specs), constant `JOB_ENDED_EVENT`.
- [ ] Failing tests: `handle` emits once after commit for COMPLETED and for FAILED; not for a duplicate (already terminal), unknown job or missing handler; the reaper emits once per job it actually failed (not for jobs a result already finished).
- [ ] Implement; commit `feat(jobs): announce job completion and failure internally`.

### Task 7: End-to-end with a real socket client
**Files:** `apps/api/test/realtime.e2e-spec.ts` (app listening on an ephemeral port).
- [ ] Cases: refused handshakes (none / bad / expired / refresh-type) get `data.code 4401`; a valid token connects; signed-callback COMPLETED → owner's socket receives `job:completed` with a signed-URL result and **no** other user's socket does; FAILED → `job:failed` with generic message for a platform error; replayed callback → exactly one event; token expiry (2 s token) → server disconnects, reconnect with a fresh token works; 6th connection evicts the oldest; a client-sent event is ignored; events for a job queued while disconnected are *not* replayed but `GET /jobs?status=active` reconciles; stopping the socket server mid-flight does not affect job completion.
- [ ] Full verification; commit `test(realtime): add Socket.io end-to-end coverage`.

### Task 8: Docs, review, PR
- [ ] `CONTRACTS_AND_EVENTS.md` §5 (handshake, 4401, expiry disconnect, cap, what is/isn't emitted, single-instance note), `API_REFERENCE.md` new "Realtime (Socket.io)" section, `SECURITY.md` note, `PROGRESS.md`.
- [ ] Fresh Opus review → fix Critical/Important; push; PR; merge when CI is green.
