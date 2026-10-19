# Outfit recommendations (API side) — Design

**Date:** 2026-10-19 · **Branch:** `feature/SEV-19-outfit-recommendations` · **Owner:** Dimath (documented fallback for Umaya's `outfit` lane; nothing is in flight, so no collision — tell Umaya).

## Intent and why

Users should open the app and get ready-made outfits built from **their own closet** (daily suggestions), with the option to save one or mark it as worn. The ranking itself is the AI side's job (`serendeva-ai`, FIM, owned by Chamath); this repo's job is everything around it: build a safe snapshot of the user's context, queue the work, store what comes back, and tell the user. Mobile (Malan/Aditha) is building against a stub today and needs real endpoints.

## What already exists (verified in code, 2026-10-19)

- Contract `outfit:recommend` is already in `packages/types/src/contracts.ts` (data + result schemas, `CONTRACT_VERSION` 1.1.0, JSON schema generated). Snapshot fields `user` / `garments` / `recentOutfits` are loose `z.record(z.unknown())`.
- Prisma already has `Outfit` (`isGenerated`, `isSaved`, `matchScore`, `occasion`, `source`), `OutfitItem`, `OutfitHistory`, `OutfitSchedule`, `CalendarEvent`, `UserPreference`, `Garment` (`wearCount`, `lastWornAt` — nothing writes them yet).
- Manual outfit endpoints (create/list/get/delete), the realtime gateway (`outfit:suggested` schema exists, no producer), the `JobResultHandler` pattern (`GarmentResultHandler`), `QueueService.enqueue`, and the try-on service's claim-job-then-enqueue pattern.
- Missing: any enqueue of `outfit:recommend`, a result handler, a job-view projection for it, weather (provider, cache, breaker), a user location/timezone, `bodyType`, save/wear endpoints, and reasoning/model-version storage on `Outfit`.

## Goals

1. `GET /outfits/suggestions/daily` returns today's closet-only suggestions, built asynchronously by the worker.
2. Results are persisted as real `Outfit` rows (`isGenerated=true`, `isSaved=false`) so they are listable, saveable, wearable and try-on-able like any other outfit.
3. The user is notified live (`outfit:suggested`, plus the existing `job:completed`) and can always reconcile via `GET /jobs`.
4. `POST /outfits/:id/save` and `POST /outfits/:id/wear` work; wearing feeds the non-repetition data (`OutfitHistory`, `Garment.wearCount`/`lastWornAt`).
5. A complete round trip is proven by an E2E test that delivers a synthetic worker result through the signed callback (the real worker is another repo).

## Non-goals (this design)

- `POST /outfits/suggestions/event` and weather (second slice; needs a provider decision and calendar context).
- Vendor/catalog items (`includeVendorItems`, `catalogCandidates`) — Stage 2.
- Any ranking/scoring/FIM logic in this repo (two-repo rule).
- Mobile changes; the Redis `cache:suggestions` cache; wardrobe-change cache invalidation; per-user timezones.

## Anti-goals (a failure even if it "works")

- Body metrics or photos ever entering the snapshot, job payload, logs or any response.
- Raw storage keys or worker-internal text in any response or push.
- Two overlapping runs for one user, or a user able to burn unbounded worker time.
- A contract-breaking payload change without a version bump (this design changes **no** contract field).

## Constraints

Layering controller → service → repository; Prisma only; strict TS, no `any`/`!`; Zod + class-validator at the boundary; every endpoint gets Swagger, `JwtAuthGuard`, rate limit and a `docs/API_REFERENCE.md` entry (a test enforces it); job results idempotent (terminal states immutable); names from `CONTRACTS_AND_EVENTS.md`; ≤ 2000 changed lines per PR.

## Design

### Flow

```
GET /outfits/suggestions/daily[?refresh=true]
  ├─ user has no READY garments                      → 200 { outfits: [] }   (no job, no quota)
  ├─ today's DAILY run COMPLETED (and no refresh)    → 200 { outfits }       (cache-first)
  ├─ a DAILY run is already active (QUEUED/PROCESSING)→ 202 { jobId }         (reuse; strict, see 5)
  ├─ daily quota (20/day) spent                      → 429
  └─ else: build snapshot → create ProcessingJob → enqueue outfit:recommend → 202 { jobId }
worker → signed callback / QueueEvents → JobResultService.handle
  → OutfitRecommendResultHandler (inside the transaction): create Outfit + OutfitItem rows
    and rewrite ProcessingJob.result to the safe { outfitIds, modelVersion }
  → job.ended (existing) → JobEventsListener pushes job:completed AND outfit:suggested { outfitIds, requestType:'DAILY' }
client: on push (or GET /jobs reconcile) → GET /outfits/suggestions/daily → 200
```

### Decisions (the how)

1. **Endpoint shape** *[my call]*: keep `GET /outfits/suggestions/daily` as `API_DESIGN.md` says, returning `200` with outfits when cached and `202 { jobId }` when it had to start work — the same 200/202 split as `POST /avatar/try-on`. A GET that starts a job is not ideal REST; accepted because the doc fixes the route, and starting is idempotent. The 200 body is `data: OutfitResponse[]` (the shape `GET /outfits` already returns, documented in `API_REFERENCE.md`), not the older `API_DESIGN.md` §6 sketch — `API_REFERENCE.md` wins for what is implemented. `?refresh=true` skips the cache hit, still reuses an active run, and counts toward the quota *[my call]*.
2. **"Today" = UTC day** *[my call]*: no per-user timezone exists.
3. **The completed job is the cache, not an Outfit query** *[my call]*: a cache hit is "the user's latest `COMPLETED` DAILY run since 00:00 UTC", read from `ProcessingJob` (`type=outfit:recommend`, `entityType='suggestions'`, `entityId='DAILY'`), then its `result.outfitIds` loaded owner-scoped. This makes an empty result (nothing suitable) a valid cached answer, so a user with an unlucky run is not re-queued on every open. Failed runs are not cached. The documented Redis `cache:suggestions` key is not built; wardrobe-change invalidation is deferred (a known limitation: a mid-day closet change shows at the next midnight UTC or with `?refresh=true`).
4. **Snapshot** (built by a new `RecommendationInputService`, never from client input):
   - `user`: `{ id, skinTone }` plus `preferences` from `UserPreference` (`preferred_styles`, `disliked_colors`). `skinTone` is profile data the product spec says to use, not body metrics *[my call — please check]*. **No `bodyType`, no measurements, no photos.**
   - `garments`: the user's `READY` garments with category, style, season, colors, fabric, tags, `wearCount`, `lastWornAt`, `isFavorite` — ids and attributes only, **never storage keys**. Capped at the 200 most recently worn/created *[my call]*.
   - `recentOutfits`: last 14 days from `OutfitHistory` (`garmentIds`, `wornAt`).
   - `weather`: `null` (the documented degraded mode); `date`: the UTC date; `maxResults`: 5 *[my call]*; `includeVendorItems` false.
   - Contract unchanged (fits the loose fields) → no version bump. Chamath is told the exact shape.
5. **One active run per user, strictly**: the claim reuses the try-on approach — create the `ProcessingJob` row first inside a Serializable transaction, backed by a partial unique index on active jobs (`QUEUED`/`PROCESSING`) for `(userId, type)` of `outfit:recommend`, like `processing_jobs_active_try_on_key` (builder reads that migration). A unique-violation means "someone just started one": return the existing run's `jobId`. Quota: DB count of the user's `outfit:recommend` jobs since 00:00 UTC, excluding runs that never reached the worker (`ENQUEUE_FAILED`), limit 20 → 429 via the existing limit-exception pattern. Failed and empty runs **do** count (they used worker time).
6. **Stale-run reaper** *[found by the builder check]*: nothing fails a lost `outfit:recommend` job today, so the strict guard in 5 would lock the user out forever. On each `GET`, runs of this user that are `QUEUED`/`PROCESSING` and older than 10 minutes *[my call]* are failed (`TIMED_OUT`) with the same single `updateManyAndReturn` approach as the try-on reaper, announced via `job.ended`, and removed from the queue. The builder decides whether to extract a shared helper from `TryOnService.failStaleJobs` or duplicate the small amount of code (prefer extraction if it stays under ~60 changed lines in the try-on service).
7. **Persisting results**: `OutfitRecommendResultHandler` (registers like `GarmentResultHandler`) validates the result with the existing Zod schema and, **inside the job's transaction**: keeps only items whose `garmentId` belongs to the user's own `READY` garments; drops an outfit left with fewer than 2 items *[my call]*; creates `Outfit` (+ `OutfitItem`) with `isGenerated=true`, `isSaved=false`, `matchScore`, `occasion`, `source`, `reasoning`, `modelVersion`, `requestType` taken from the **job's own payload**, not the worker; then **rewrites `ProcessingJob.result` to `{ outfitIds, modelVersion }`** so the raw worker output (including free-text reasoning) is not retained or exposed on the job. Idempotent through the existing terminal-state guard. A schema-invalid result, or one with no valid outfit left, completes with `outfitIds: []` and logs an error with the job id (it is a worker bug, but a thrown error would roll back the terminal update and leave the job stuck).
8. **Schema (additive migration)**: nullable `Outfit.reasoning`, `Outfit.modelVersion`, `Outfit.requestType` (`DAILY`/`EVENT`); optional `reasoning` and `modelVersion` on `OutfitResponse`. The partial unique index from 5.
9. **Client-safe job view**: `JobViewService` projects `outfit:recommend` results as `{ outfitIds }` (deny-by-default for every other shape). This works because of 7: the stored result is already the safe shape.
10. **`outfit:suggested`**: `JobEventsListener` (already reacting to `job.ended`) additionally emits it for a `COMPLETED` `outfit:recommend` job with a non-empty `outfitIds`, through `RealtimeEmitterService`. No change to `JobResultHandler` or to `JobResultService`'s shared event contract.
11. **Save / wear**: `POST /outfits/:id/save` sets `isSaved=true` (idempotent, returns the outfit; owner-scoped, foreign/unknown = the same 404). `POST /outfits/:id/wear` (optional `{ rating?, notes? }`) writes one `OutfitHistory` row and, in the same transaction, increments `wearCount` and sets `lastWornAt` on the outfit's garments; repeating it for the same outfit within the same UTC day returns the existing entry instead of double counting *[my call]*.
12. **Cross-repo**: no contract field changes. The worker consumer is Chamath's; local/CI proof uses a synthetic signed callback, as the try-on tests do.

### Delivery in three PRs (each ≤ 2000 lines)

- **PR A — daily suggestions end to end:** migration, snapshot, GET daily, claim/quota/reaper, result handler, job-view projection, `outfit:suggested`, docs, E2E. (If it nears 2000 lines, split the reaper out as its own small PR first.)
- **PR B — save + wear.**
- **PR C — event suggestions + weather** (own design: provider, circuit breaker, calendar context).

## Left to the builder

File layout inside `modules/outfit`, DTO/Zod naming, exact garment-cap number, exact exception class names, query tuning, test fixtures — following the surrounding code.

## Risks / open items to tell people

- Umaya (documented owner): this lane is being taken as the fallback; nothing of hers is in flight.
- Chamath: the exact snapshot shape and that `weather` is `null` for now; confirm the worker tolerates empty `preferences`/`recentOutfits`.
- Malan/Aditha: the 200/202 contract for the daily endpoint, to replace their stub.
- Stale suggestions after closet changes (decision 3) and UTC "today" (decision 2) are accepted limitations for this slice.
