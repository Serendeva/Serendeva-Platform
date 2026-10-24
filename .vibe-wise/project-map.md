# Project Map

## Purpose
Séréndeva: digitize wardrobe, avatar try-on, outfit suggestions. Repo `serendeva-platform` (this) is TS only; AI worker in `serendeva-ai`.

## Requirements
Push `job:completed` / `job:failed` to the owning user over authenticated Socket.io (plan: docs/superpowers/plans/2026-10-18-socketio-gateway.md). WebSocket is a hint; GET /jobs stays source of truth.

## Components
- apps/api/src/modules/notification/realtime/: socket-io.adapter, realtime-auth.service, realtime.gateway (committed); realtime-emitter.service, job-events.listener (written, uncommitted)
- apps/api/src/infrastructure/queue/: job-result.service, job-ended.event.ts (uncommitted)
- apps/api/src/modules/jobs/: JobsService, JobViewService
- packages/types/src/realtime.ts: shared payload schemas

## Main Flow
worker result -> JobResultService -> (job.ended event: NOT yet emitted) -> JobEventsListener -> RealtimeEmitterService -> RealtimeGateway room user:{id} -> mobile client
Implemented (commit 003588e): NotificationModule imports JobsModule, registers gateway/auth/emitter/listener, exports emitter; JobsModule exports JobsService. Implemented (commit c1f60b0): JobResultService.handle emits job.ended {jobId,userId} after commit, both statuses, skips ownerless, errors swallowed. Implemented: TryOnService.failStaleJobs uses one updateManyAndReturn and emits job.ended per reaped job (exactly the rows it changed). Implemented (commit 524c328): apps/api/test/realtime.e2e-spec.ts part A (handshake refusals, owner-only routing with positive control, multi-device, replay exactly-once, safe payload). Implemented part B (this commit): expiry disconnect + reconnect, oldest-socket eviction, forged/oversized client events, no replay + GET /jobs reconcile, broken emit never affects completion. Docs implemented (CONTRACTS_AND_EVENTS §5, API_REFERENCE §7 Realtime, SECURITY §5.5, PROGRESS.md). Reviewed (Opus), fixed (connection:evicted signal, CORS doc wording, weak test), PR #31 squash-merged to develop (116be72). Known gap (separate mobile PR): apps/mobile realtimeClient does not reconnect after 'io server disconnect' at token expiry.

## Data and Trust Boundaries
Handshake auth: access JWT in socket.handshake.auth.token only. Payloads are client-safe job views, never raw results.

## Build and Deployment
pnpm --filter @serendeva/api typecheck | exec vitest run <path>; pnpm --filter @serendeva/types test.

## Unknowns
Wiring design, where job.ended is emitted in JobResultService, E2E test setup.

## Outfit recommendations (merged 2026-10-19, PR #33)
GET /outfits/suggestions/daily -> RecommendationService (garments? -> reaper -> cache -> active run -> quota -> snapshot -> ProcessingJob + enqueue outfit:recommend) -> worker (serendeva-ai, not built here) -> QueueEvents/callback -> JobResultService -> OutfitRecommendResultHandler (stores Outfit rows, rewrites job.result to {outfitIds, modelVersion}) -> job.ended -> JobEventsListener -> job:completed + outfit:suggested.
