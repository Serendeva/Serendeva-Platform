# Séréndeva — Contracts, Events & Naming Registry

> The **canonical registry** for every machine-readable name in the system: BullMQ queues and job types, job payload/result envelopes, the worker callback, WebSocket events, in-process domain events, R2 object keys, and Redis key namespaces. If a name crosses a module, process, or repo boundary, it is defined **here first**, then implemented in `@serendeva/types` (`contracts.ts`). Nothing in this file is optional — a payload or event that doesn't match this registry is a bug.

---

## 1. Naming Grammar (memorize this table)

| Thing | Grammar | Example | Why this shape |
|---|---|---|---|
| **BullMQ queue** | `kebab-case` domain noun, singular | `garment`, `avatar`, `body`, `outfit`, `platform` | One queue per domain → independent concurrency & rate control |
| **BullMQ job type** (command) | `<domain>:<imperative-verb>` | `garment:process`, `avatar:generate` | Colon + imperative = "do this" (a command) |
| **Domain event** (in-process, NestJS `EventEmitter`) | `<domain>.<past-tense>` | `garment.processed`, `user.registered` | Dot + past tense = "this happened" (a fact). Commands and facts must never look alike. |
| **WebSocket event** (server → client) | `<domain>:<noun-or-past-tense>` | `job:completed`, `job:progress` | Mirrors what mobile/web devs see in dev tools |
| **Redis key** | `<namespace>:<...>:<id>` | `cache:wardrobe:usr_123:list` | Namespace prefix enables targeted `SCAN`/flush and per-namespace TTL policy |
| **R2 object key** | `/`-separated path, ids embedded | `users/{userId}/garments/{garmentId}/processed.png` | Prefix-scoped credentials + prefix lifecycle rules depend on it |
| **Error code** | `SCREAMING_SNAKE_CASE`, `<DOMAIN>_<PROBLEM>` | `GARMENT_NOT_FOUND` | See `API_DESIGN.md` §12 |
| **Env var** | `SCREAMING_SNAKE_CASE` | `INTERNAL_SERVICE_SECRET` | — |

**Rule of thumb:** `:` = message that crosses a process (queue/socket), `.` = event inside one process, `/` = storage path.

---

## 2. Queue & Job Registry

### 2.1 Queues

| Queue | Consumed by | Job types | Concurrency guidance (MVP) |
|---|---|---|---|
| `garment` | `serendeva-ai` worker | `garment:process`, `garment:generate-3d` | 2 (CPU-bound image work) |
| `body` | `serendeva-ai` worker | `body:measure` | 1 (heaviest CV pipeline; photos are sensitive — drain fast) |
| `avatar` | `serendeva-ai` worker | `avatar:generate`, `avatar:render-try-on` | 1 |
| `outfit` | `serendeva-ai` worker | `outfit:recommend` | 4 (lighter, latency-sensitive) |
| `catalog` *(Stage 2)* | `serendeva-ai` worker | `catalog:process` | 2 |
| `platform` | **the API itself** (NestJS BullMQ processor) | `user:purge`, `user:export`, `assets:sweep-orphans`, `jobs:prune`, `email:send` | 4 |

> **Listener gap (updated 2026-11-01):** the API's `QueueEventsListener` listens to `garment`, `body`, `avatar` and `outfit`. Results on `catalog` would not be persisted; add the listener before a producer or a worker handler for that queue goes live. The worker consumes only queues it has a handler for, which today is `outfit`; `body:measure` jobs wait in the `body` queue until a handler exists.

> The AI repo consumes only the first five queues. The `platform` queue never leaves the platform — it exists so the API's own heavy/deferrable work (account purges, nightly sweeps, email) also obeys the "never block a request" rule.

**Platform queue as built** (`apps/api/src/modules/platform/`): `PlatformWorker` consumes the queue (concurrency 4) and routes a job to the `PlatformJobHandler` whose `jobType` equals the BullMQ job name; an unknown name fails at once (`UnrecoverableError`, no retries). Platform jobs do **not** create `ProcessingJob` rows (that table is the user-visible job record, and `QueueEventsListener` does not listen to this queue); their record is BullMQ's own (failed jobs kept 7 days) plus the log. **Envelope:** the platform queue is internal, so it is not bound by the cross-repo envelope rule. Scheduled jobs carry an empty `data` (BullMQ generates their ids); jobs a request enqueues (`email:send`) go through `QueueService.enqueue`, so they carry the normal envelope (`traceId`, `userId`). Recurring jobs are BullMQ job schedulers keyed by a fixed id (`PLATFORM_SCHEDULES`, cron in UTC); `QueueService.syncSchedules` runs at every API start, in the background (startup never waits for Redis): it adds missing schedules, updates changed ones, leaves unchanged ones alone (re-upserting would push an overdue run to tomorrow) and removes schedules no longer declared, so N instances still produce one job per tick. **Rules for handlers:** (1) safe to re-run, because delivery is at-least-once and a job cut off at shutdown is re-delivered; (2) return only counts, because BullMQ keeps the return value in Redis; (3) **re-derivable**: a job that is lost (for example an old instance in a rolling deploy rejects a type it does not know, which fails permanently) must be re-found by the next nightly scan of database state, never be the only record that work is owed. `PLATFORM_WORKER_ENABLED=false` turns the worker and the schedule sync off for an instance. Implemented: `assets:sweep-orphans` (nightly 02:30 UTC, before the prune), `jobs:prune` (nightly 03:00 UTC) and `user:purge` (nightly 03:30 UTC). `user:export` ("download my data") is the one **per-request** platform job: `DataExportService` writes a `DataExport` row, then enqueues `user:export` with `jobId = DataExport.id` and envelope `data: { exportId }` (the handler takes the account from the row, not the envelope); it writes `tmp/exports/{userId}/{exportId}.json` (§6) and is idempotent (fixed key, conditional `PENDING -> READY`). Rule 3 holds because the `DataExport` row, not the queue message, is the record that an export is owed: a lost job leaves a `PENDING` row that is failed (`TIMED_OUT`) after 15 minutes when its owner next calls, and pruned after 30 days. No new Redis namespace (state is in Postgres); no cross-repo contract change (`CONTRACT_VERSION` unchanged: the platform queue never leaves the API). `user:purge` is a **scan job, not a per-user job**: it carries no payload, finds every account whose `deletionRequestedAt` is more than 30 days old, and erases each one (rule 3 above: the scan, not a queued message, is the record that an erasure is owed). **`email:send` is reserved but not built:** the auth mails (verification, reset, password-changed) go straight from `EMAIL_SERVICE` to Resend over HTTP, not through this queue, because the message holds a live single-use token and a queued job would keep that token in Redis job data until it is processed and then (failed jobs: 7 days) after. Registration and `forgot-password` send in the background and swallow-and-log a failure; `resend-verification` waits and reports `503 EMAIL_DELIVERY_FAILED`. Revisit the queue (with a payload that carries the user id, not the link) only if retries become necessary.

**Key prefix.** Queues live under BullMQ's default prefix (`bull`) unless the API is started with `QUEUE_PREFIX`; a worker must then be given the same prefix to see its jobs. Production leaves it unset, so the cross-repo contract is unchanged. It exists so that several processes sharing one Redis do not share queues: the API's e2e files each get their own, because a stub worker in one file used to take the jobs another file had just queued.

### 2.2 Default job options (set once in `QueueService`, override per job type only with a reason)

```ts
const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },   // 5s → 10s → 20s
  removeOnComplete: { age: 86400, count: 1000 },     // 24 h: a result the API missed is applied by the reconcile (OPERATIONS §4.1) only while BullMQ still holds the job; `count` bounds Redis memory; the durable record lives in processing_jobs
  removeOnFail: { age: 7 * 24 * 3600 },              // keep failures 7 days for the DLQ runbook
} as const;
```

`jobId` passed to BullMQ **must equal** the `ProcessingJob.id` (cuid) row created in the same transaction-ish step — this is what makes retries, callbacks, and progress events correlate, and it makes enqueueing idempotent (BullMQ dedupes on jobId).

---

## 3. Job Payload Contract (platform → worker)

### 3.1 Envelope — every job, no exceptions

```jsonc
{
  "contractVersion": "2.0.0",       // semver of the whole contract package (REPOSITORY_MANAGEMENT.md §6)
  "jobId": "job_cm3x…",             // == ProcessingJob.id == BullMQ jobId
  "traceId": "req_9f2c…",           // correlation id from the originating HTTP request
  "userId": "usr_cm3x…",            // owner; null only for system jobs
  "enqueuedAt": "2026-07-08T10:15:00.000Z",
  "data": { /* job-type-specific, defined below */ }
}
```

`traceId` must contain at least one non-whitespace character. Contract 2.0.0 rejects empty and whitespace-only IDs; valid IDs are preserved exactly. This is a breaking tightening: update and deploy the AI consumer to accept contract 2.0.0 before the API begins emitting it.

**Hard rules:**
- Assets are referenced by **R2 object key**, never by signed URL. A signed URL expires while the job waits in a backlog; a key never does. The worker holds its own scoped R2 credentials (`SECURITY.md` §6.2).
- Payloads must stay **< 100 KB**. There is no pointer-to-R2 form: the worker reads `data` from the payload only. The producer keeps the payload inside the limit itself. For `outfit:recommend` the API caps the snapshot at 200 garments and then drops the lowest-ranked garments until `data` is at most 90 KB of JSON (`SNAPSHOT_MAX_BYTES`, `apps/api/src/modules/outfit/recommendation/`), logging the counts when it does. A job type that can outgrow the limit needs the same guard in its producer.
- The worker never reads the database. Everything it needs is in the payload. This is what keeps the two-repo boundary real.

### 3.2 `garment:process`

```jsonc
// data
{
  "garmentId": "gar_cm3x…",
  "originalImageKey": "users/usr_1/garments/gar_1/original.jpg",
  "options": { "generate3d": false }          // MVP default false; 3D is a separate job
}

// result (see §4 result envelope)
{
  "processedImageKey": "users/usr_1/garments/gar_1/processed.png",
  "thumbnailKey": "users/usr_1/garments/gar_1/thumb.webp",
  "classification": {
    "category": "TOP",                        // GarmentCategory enum
    "style": "SMART_CASUAL",                  // GarmentStyle enum, nullable
    "primaryColor": "#4A90D9",
    "secondaryColor": "#FFFFFF",
    "colorPalette": ["#4A90D9", "#FFFFFF"],
    "fabric": "cotton",                       // nullable
    "tags": ["oxford", "long-sleeve"],
    "confidence": 0.91                        // 0–1; below threshold → API leaves category null for user confirmation
  },
  "detectedMeasurements": {                   // nullable block
    "lengthCm": 74.0, "widthCm": 54.5, "sleeveLenCm": 63.0, "sizeLabel": "M"
  }
}
```

### 3.3 `garment:generate-3d` *(Stage 1.5 — behind a feature flag)*

```jsonc
// data
{ "garmentId": "gar_…", "processedImageKey": "users/…/processed.png",
  "measurements": { "lengthCm": 74.0, "widthCm": 54.5 } }
// result
{ "meshKey": "users/…/model.glb", "textureKey": "users/…/texture.jpg",
  "thumbnailKey": "users/…/model-thumb.webp", "polyCount": 12000, "fileSizeBytes": 1848000 }
```

### 3.4 `body:measure`

```jsonc
// NOTE (2026-11-01): `POST /users/me/body-metrics/detect` enqueues body:measure (photos under tmp/body-photos/{userId}/{jobId}/); the photo avatar flow separately sends photos in avatar:generate (§3.5).
// data — photo keys point into the TRANSIENT prefix (auto-deleted; see DATA_LIFECYCLE.md §3)
{
  "frontPhotoKey": "tmp/body-photos/usr_1/job_abc/front.jpg",
  "sidePhotoKey":  "tmp/body-photos/usr_1/job_abc/side.jpg",
  "referenceObject": "A4_PAPER",              // "A4_PAPER" | "CREDIT_CARD" | "NONE"
  "declaredHeightCm": 175.5                   // nullable; improves calibration
}

// result
{
  "measurements": {
    "heightCm": 175.5, "chestCm": 96.2, "waistCm": 82.1, "hipsCm": 98.0,
    "shoulderWidthCm": 45.3, "armLengthCm": 62.0, "inseamCm": 79.5, "neckCircCm": 38.0
  },
  "confidence": 0.83,
  "bodyType": "MESOMORPH",                    // nullable, model-dependent
  "photosDeleted": true                       // worker MUST delete inputs and attest here
}
```

### 3.5 `avatar:generate`

```jsonc
// data — measurements are inlined so the worker needs no DB
{
  "avatarId": "avt_…",
  "measurements": { "heightCm": 175.5, "chestCm": 96.2, "waistCm": 82.1, "hipsCm": 98.0 },
  "skinTone": "#8D5524",                      // nullable
  "bodyPhotoKeys": null,                      // or transient tmp/ keys when photo-based
  "declaredHeightCm": 175.5                   // contract 1.3.0: the height the person stated, centimetres, positive. REQUIRED (non-null) when
                                              // bodyPhotoKeys is set (the worker scales the body from it, decision 0001); in the
                                              // measurements flow it repeats measurements.heightCm, or null when none is saved
}
// result
{ "meshKey": "users/usr_1/avatar/avt_1/model.glb",
  "thumbnailKey": "users/usr_1/avatar/avt_1/thumb.webp",
  "polyCount": 15000, "fileSizeBytes": 2400000, "photosDeleted": true }
```

**Worker write ordering (regeneration safety):** `meshKey` / `thumbnailKey` are the same keys for every attempt of the same avatar, and a user's *previous* avatar stays in use if an attempt fails. The worker must therefore write the final `model.glb` / `thumb.webp` **only as its last step, after which nothing can fail** (build and verify in a job-scoped scratch location first). If a worker does overwrite them and then fails, the API cannot know; it conservatively invalidates cached try-on renders when it restores the previous avatar.

### 3.6 `avatar:render-try-on`

```jsonc
// data — snapshot only; worker never queries the DB. API must require READY avatar + non-empty outfit.
{
  "avatarId": "avt_1",
  "avatarMeshKey": "users/usr_1/avatar/avt_1/model.glb",
  "outfitId": "outfit_1",
  "items": [
    {
      "outfitItemId": "outfit_item_1",
      "garmentId": "gar_1",                  // nullable for vendor-backed items
      "catalogItemId": null,                 // nullable for wardrobe-backed items
      "category": "TOP",                    // GarmentCategory enum
      "processedImageKey": "users/usr_1/garments/gar_1/processed.png",
      "meshKey": "users/usr_1/garments/gar_1/model.glb",       // nullable until 3D generation exists
      "textureKey": "users/usr_1/garments/gar_1/texture.jpg"   // nullable until 3D generation exists
    }
  ],
  "options": { "output": "BOTH", "pose": "FRONT_STANDING" }    // output: PREVIEW|SCENE|BOTH
}

// result
{
  "avatarId": "avt_1",
  "outfitId": "outfit_1",
  "previewKey": "users/usr_1/outfits/outfit_1/try-on/job_1/preview.webp",
  "sceneKey": "users/usr_1/outfits/outfit_1/try-on/job_1/scene.glb",
  "thumbnailKey": "users/usr_1/outfits/outfit_1/try-on/job_1/thumb.webp",
  "modelVersion": "vto-0.1.0",
  "fileSizeBytes": 3200000,
  "durationMs": 24000
}
```

`previewKey` is required because mobile/web need an immediate image preview for outfit cards. `sceneKey` is nullable so the same job can support a 2D virtual try-on provider first and a full 3D scene later without changing the contract. The API's public `POST /avatar/try-on` route maps to this job type.

**Job bookkeeping (API-side, not part of the worker contract):** the `ProcessingJob` has `entityType = "outfit"`, `entityId = outfitId` and `inputHash = sha256(canonical(payload data) + avatar.processedAt)`. A partial unique index allows one `QUEUED|PROCESSING` try-on job per user + outfit. On completion the result handler upserts the `TryOnRender` cache row (one per user + outfit + `output` + `pose`, options read from the stored payload) using the request-time `inputHash`; it skips the write (and still completes the job) if the avatar/outfit was deleted, the ids do not match the request, the hash is missing, or any returned key is not inside `users/{userId}/outfits/{outfitId}/try-on/{jobId}/`. When the skip is because the avatar or outfit no longer exists, the job's own folder is deleted (best effort) so the already-uploaded render is not orphaned. Completing emits the domain event `avatar.try-on.processed` (`{ entityId: outfitId }`). Superseded render files under `.../try-on/{oldJobId}/` are removed by the `assets:sweep-orphans` platform job (R2 pass: anything under `users/` older than 24 h that no row names by exact key; DATA_LIFECYCLE.md §5).

### 3.7 `outfit:recommend`

```jsonc
// data — a SNAPSHOT; worker never queries the DB. Kept under 100 KB by the producer (§3.1).
{
  "requestType": "DAILY",                     // "DAILY" | "EVENT"
  "date": "2026-07-09",
  "occasion": "WORK",                         // nullable; Occasion enum
  "calendarEventId": "evt_…",                 // nullable
  "weather": { "tempC": 29.5, "condition": "RAIN", "isDaytime": true },  // nullable
  "constraints": { "includeVendorItems": false, "budget": null, "currency": "USD", "maxResults": 5 },
  "user": { "skinTone": "#8D5524", "bodyType": "MESOMORPH",
            "preferences": { "preferredStyles": ["SMART_CASUAL"], "dislikedColors": ["#FF0000"] } },
  "garments": [                               // READY garments only, trimmed projection
    { "id": "gar_1", "category": "TOP", "style": "CASUAL", "primaryColor": "#4A90D9",
      "season": ["SUMMER"], "lastWornAt": "2026-07-01", "wearCount": 12, "isFavorite": true }
  ],
  "recentOutfits": [ { "garmentIds": ["gar_1","gar_4"], "wornAt": "2026-07-06" } ],  // last 14 days, for non-repetition
  "catalogCandidates": []                     // Stage 2: pre-filtered vendor items
}

// result — API persists these as Outfit + OutfitItem rows
{
  "outfits": [
    {
      "matchScore": 92.5,
      "occasion": "WORK",
      "source": "WARDROBE",                   // OutfitSource enum
      "items": [ { "garmentId": "gar_1", "catalogItemId": null, "category": "TOP" } ],
      "reasoning": "Light cotton for 29°C; navy pairs with your skin tone; not worn in 8 days."
    }
  ],
  "modelVersion": "fim-0.3.1"                 // NFR-28 explainability + reproducibility
}
```

> `user.preferences` is read through the shared parser in `@serendeva/types` (`preferences.ts`): `preferredStyles` holds `GarmentStyle` values, `dislikedColors` upper-case `#RRGGBB`, and a list the user has not set (or whose stored value is malformed) is **omitted** from the object. Colour case has never been significant; readers should compare case-insensitively.

> `reasoning` is **required** on every recommendation (SRS NFR-28 — AI explainability). `modelVersion` lets us correlate complaints with model releases.

### 3.8 `catalog:process` *(Stage 2 — contract 1.2.0)*

A vendor catalog photo → cut-out + classification, and optionally a 3D asset. Same pipeline as `garment:process` (and, with `generate3d`, `garment:generate-3d`) but for vendor-owned images under `vendors/{vendorId}/catalog/{catalogItemId}/`.

```jsonc
// data
{
  "catalogItemId": "cat_1",
  "vendorId": "ven_1",
  "originalImageKey": "vendors/ven_1/catalog/cat_1/original.jpg",
  "options": { "generate3d": false },         // default false; the switch for the optional 3D step
  "vendorHints": {                            // everything optional; default {}
    "category": "TOP", "style": "SMART_CASUAL", "primaryColor": "#4A90D9", "tags": ["oxford"]
  }
}

// result
{
  "processedImageKey": "vendors/ven_1/catalog/cat_1/processed.png",
  "thumbnailKey": "vendors/ven_1/catalog/cat_1/thumb.webp",
  "classification": { /* identical to garment:process (§3.2) */ },
  "detectedMeasurements": null,               // same nullable block as §3.2
  "asset3d": {                                // null unless options.generate3d and it succeeded
    "meshKey": "vendors/ven_1/catalog/cat_1/model.glb",
    "textureKey": "vendors/ven_1/catalog/cat_1/texture.jpg",       // nullable
    "thumbnailKey": "vendors/ven_1/catalog/cat_1/model-thumb.webp", // nullable
    "polyCount": 12000, "fileSizeBytes": 1848000
  },
  "extra": {}                                 // vendor-specific output with no typed field yet
}
```

- `vendorHints` are the brand's own labels. The worker may use them as evidence but **the platform keeps the vendor's values** for fields the vendor supplied; the classification is advisory for those.
- **Growth rule (applies to every payload):** additions are optional or defaulted and ship as a minor bump; readers ignore keys they do not know (the Zod schemas strip them and the generated JSON Schema omits `additionalProperties`). `options` is where new switches land, `extra` carries output that has no typed field yet. Removing or retyping a field is a major bump.
- `asset3d` maps onto `Catalog3DAsset` (the contract is stricter than the nullable `fileSize`/`polyCount` columns: the worker always reports both); `processedImageKey` maps onto `CatalogItem.imageKey`. `CatalogItem` has no thumbnail column yet, so the vendor PR must add one (or derive the thumbnail from the folder) before `thumbnailUrl` can be signed. The API accepts the result only if every returned key lies inside `vendors/{vendorId}/catalog/{catalogItemId}/`.

---

## 4. Result Delivery (worker → platform)

### 4.1 One primary channel

**BullMQ job completion (`QueueEvents` + return value) is the single primary channel.** The worker returns the result object from the job handler; the API's `QueueEvents` listener persists it. The signed HTTP callback (`POST /internal/jobs/:jobId/callback`) is a **fallback/secondary** path used only where a job needs to push rich intermediate side effects — never both for the same terminal state by design, but the handler must tolerate both anyway (§4.3).

### 4.2 Result envelope (same shape on either channel)

```jsonc
{
  "contractVersion": "2.0.0",
  "jobId": "job_cm3x…",
  "type": "garment:process",
  "status": "COMPLETED",                      // "COMPLETED" | "FAILED"
  "entityId": "gar_cm3x…",
  "result": { /* per-type result, §3 */ },    // null when FAILED
  "error": null,                              // or { "code": "BG_REMOVAL_FAILED", "message": "…", "retryable": false }
  "startedAt": "2026-07-08T10:15:02.000Z",
  "finishedAt": "2026-07-08T10:15:11.000Z",
  "workerVersion": "serendeva-ai@1.4.2"
}
```

Worker error codes are their own namespace (documented in `serendeva-ai`'s `AGENTS/CONTRACTS_AND_EVENTS.md` §8, mirrored in `contracts.ts`): `BG_REMOVAL_FAILED`, `CLASSIFICATION_LOW_CONFIDENCE`, `LANDMARKS_NOT_FOUND`, `REFERENCE_OBJECT_NOT_FOUND`, `MESH_GENERATION_FAILED`, `INPUT_ASSET_MISSING`, `CONTRACT_VERSION_MISMATCH`. `retryable: false` short-circuits BullMQ retries (e.g., no person detected in the photo — retrying won't help; the user must re-shoot).

### 4.3 Idempotent result handling (non-negotiable)

The API's result handler (shared by QueueEvents listener and callback controller) must be a **state machine, not a setter**:

1. Load `ProcessingJob` by `jobId`. Unknown id → log warn, return 200 (callback) / ack (event). Never 500 on a duplicate.
2. Allowed transitions: `QUEUED|PROCESSING → COMPLETED|FAILED`. If the row is already terminal, **no-op and return success** — duplicates arrive whenever both channels fire, a retry overlaps a slow ack, or the worker restarts mid-report.
3. Apply domain side effects (update `Garment`/`Avatar` row, emit `garment.processed`, push `job:completed` over WS) **inside the same transition guard**, so a duplicate can never double-fire a notification.
4. Log a `contractVersion` mismatch (major only) as an error metric — that's the drift alarm.

### 4.4 Callback authentication (exact construction)

```
signature = hex( HMAC-SHA256( key = INTERNAL_SERVICE_SECRET,
                              message = "${X-Serendeva-Timestamp}.${rawRequestBody}" ) )
```

Headers: `X-Serendeva-Signature`, `X-Serendeva-Timestamp` (unix seconds). Reject if: skew > 300 s, signature mismatch (constant-time compare), or body > 1 MB. The timestamp is **inside** the signed message, so a replayed body can't be re-stamped. Replay of the identical request within the window is harmless because the handler is idempotent (§4.3).

---

## 5. WebSocket Contract (Socket.io)

Implemented in `apps/api/src/modules/notification/realtime/`. Payload schemas live in `@serendeva/types` (`realtime.ts`, platform-only — not part of the cross-repo job contract, so no `contractVersion` change).

### 5.1 Connecting

- **Where:** the API server root, Socket.io path `/socket.io` (not under `/api/v1`). **WebSocket transport only** (`transports: ['websocket']`) — there is no polling fallback.
- **Auth:** the **access** JWT goes in the handshake `auth.token` — never in the URL/query or a header. The server checks signature, expiry and `type === 'access'` (a refresh token is refused), then looks the account up (one primary-key query per handshake) and refuses one that is pending deletion or gone, exactly as `JwtStrategy` does for REST. Deleting an account (`DELETE /users/me`) also drops that user's live sockets at once (`user.deactivated` domain event).
- **Refusal:** any missing/invalid/expired/wrong-type token refuses the connection with a `connect_error` whose `message` is `Unauthorized` and `data.code` is `4401`. The reason is never explained further.
- **Origins:** the server sends the same `WEB_ORIGIN` / `MOBILE_ORIGIN` CORS headers as HTTP, but browsers do not enforce CORS on WebSocket upgrades and the server does not reject other `Origin`s. Access control is the bearer token in the handshake, not the origin (there is no cookie, so no cross-site hijack).

### 5.2 Lifetime and limits

- **Rooms:** on connect the gateway joins the socket to `user:{userId}`. All user-scoped emits target only that room. (`admin:metrics` for role-guarded dashboards is not built.)
- **Token expiry:** the server **disconnects each socket at its token's expiry** (reason `io server disconnect`). Socket.io clients do **not** auto-reconnect after a server-initiated disconnect, so the client must reconnect itself, presenting a fresh access token via its `auth` callback.
- **Connection cap:** at most **5 live sockets per user**. A 6th connection drops that user's *oldest* socket, after first sending it the `connection:evicted` event (§5.3). Both an eviction and a token expiry end in `io server disconnect`, so a client must use that event to tell them apart: **do not auto-reconnect after `connection:evicted`** (it would evict another of the user's sockets and the tabs would evict each other forever); after a plain expiry disconnect, reconnect with a fresh token.
- **Client → server events: none.** Anything a client sends is ignored; messages over **1 KB** make the server drop that connection. Don't add inbound events without updating this section.
- **Single instance:** rooms are in memory. Running more than one API instance requires the Socket.io Redis adapter (not built).

### 5.3 Events (server → client)

| Event | Payload | Emitted when | Status |
|---|---|---|---|
| `job:completed` | `{ jobId, type, entityId, result }` | Terminal transition to COMPLETED (once, §4.3) | **Live** |
| `job:failed` | `{ jobId, type, entityId, error: { code, message } }` | Terminal transition to FAILED, including a job failed `TIMED_OUT` by the try-on stale-job reaper or by the nightly `assets:sweep-orphans` (only for a job BullMQ no longer has) | **Live** |
| `connection:evicted` | *(no payload)* | Sent only to the socket being dropped because its user opened a 6th; **do not auto-reconnect** | **Live** (connection-level signal, not a user event; not in `WS_EVENTS` or the versioned job contract) |
| `job:progress` | `{ jobId, type, progress: 0–100, message? }` | Worker reports BullMQ progress | Schema only — worker progress is not persisted, nothing emits it |
| `outfit:suggested` | `{ outfitIds: string[], requestType }` | A daily recommendation run completed with at least one stored outfit (sent right after `job:completed`; `requestType: 'DAILY'`) | **Live** for daily suggestions; `EVENT` runs come with event suggestions |
| `notification` | `{ id, title, body, action?: { type, targetId } }` | General product notifications | Schema only — no producer yet |

The `result` / `error` in `job:completed` / `job:failed` are the same **client-safe projection** `GET /jobs/:jobId` returns (`JobViewService`) — never the raw worker result, which contains R2 keys. Platform failures carry a generic message, not internal error text. API-side aborts that the caller already saw as an HTTP error (e.g. an enqueue failure) emit nothing.

### 5.4 Reconnect contract

WS is a *hint*, not a source of truth. **Missed events are never replayed** — an event for a job that ended while the client was offline is gone. After every (re)connect, clients must reconcile via `GET /jobs?status=active` (and fetch any job they were waiting on with `GET /jobs/:jobId`) so a missed `job:completed` cannot strand a spinner. TanStack Query refetch-on-reconnect handles this for free.

### 5.5 How a push is produced (backend)

`JobResultService.handle` (and the try-on reaper) announce a terminal job with the internal `job.ended` event `{ jobId, userId }` **after** the database commit, and only for the delivery that won the transition — a replayed callback or a lost race announces nothing. `JobEventsListener` loads the owner's job view and `RealtimeEmitterService` validates the payload against its schema and emits to the room. Emitting is best effort: a socket failure is logged and never affects job processing.

**Phone push (Expo) follows the same event.** `JobEventsListener` also hands the finished job to `PushNotifierService`, which decides from one shared table (`JOB_NOTIFICATION_COPY` in `@serendeva/types`, also used by the app's banner so the two never differ) whether it is worth a push: avatar and try-on, done or failed; a garment only when it fails; and `outfit:suggested` when a run stored outfits (`OUTFIT_SUGGESTIONS_COPY`). `PushService` sends to every `PushToken` of the owner (active accounts only) through the `PUSH_TRANSPORT` port — `ExpoPushTransport` (plain `fetch` to Expo, 10 s timeout, 100 per request) when `PUSH_ENABLED=true`, otherwise a logging stub. It is best effort like the socket emit: a failure is logged without any token and never touches the job; a ticket with `DeviceNotRegistered` deletes that token. **Payload:** `{ title, body, data: { type, targetId } }` where `type` is `garment | avatar | outfit | outfits` — nothing that names a garment, a photo, a measurement or an error, because a lock screen is public. Receipts (late delivery errors) are not read yet.

---

## 6. R2 Object Key Scheme

```
users/{userId}/garments/{garmentId}/original.{jpg|png|webp}   # raw upload (EXIF-stripped at API)
users/{userId}/garments/{garmentId}/processed.png             # background removed
users/{userId}/garments/{garmentId}/thumb.webp                # ≤ 200KB thumbnail
users/{userId}/garments/{garmentId}/model.glb                 # 3D asset (optional)
users/{userId}/garments/{garmentId}/texture.jpg
users/{userId}/avatar/{avatarId}/model.glb
users/{userId}/avatar/{avatarId}/thumb.webp
users/{userId}/outfits/{outfitId}/preview.webp
users/{userId}/outfits/{outfitId}/try-on/{jobId}/preview.webp
users/{userId}/outfits/{outfitId}/try-on/{jobId}/scene.glb
users/{userId}/outfits/{outfitId}/try-on/{jobId}/thumb.webp
vendors/{vendorId}/catalog/{catalogItemId}/original.{ext}
vendors/{vendorId}/catalog/{catalogItemId}/processed.png
vendors/{vendorId}/catalog/{catalogItemId}/thumb.webp
vendors/{vendorId}/catalog/{catalogItemId}/model.glb              # optional 3D (catalog:process, generate3d)
vendors/{vendorId}/catalog/{catalogItemId}/texture.jpg
vendors/{vendorId}/catalog/{catalogItemId}/model-thumb.webp
tmp/body-photos/{userId}/{jobId}/{front|side}.jpg             # TRANSIENT — 24h lifecycle rule (DATA_LIFECYCLE.md §3)
tmp/exports/{userId}/{exportId}.json                          # GDPR export (user:export) — 7d lifecycle rule; one fixed key per export; deleted by user:purge
public/…                                                      # marketing/static only; nothing user-derived
```

**Rules:**
- The **database stores keys, never URLs** (`DATABASE_SCHEMA.md` §3.6). Response DTOs mint signed GET URLs (1 h expiry) at read time. Clients must treat asset URLs as ephemeral and re-fetch, never persist them.
- Everything under `users/` and `tmp/` is private; there is no public ACL on those prefixes, ever.
- The AI worker's R2 credential is scoped to `users/*`, `vendors/*`, `tmp/*` — it cannot touch `public/` or bucket settings. R2 tokens scope to a whole bucket, not a prefix, so with the worker-bucket split (`docs/decisions/worker-bucket.md`) the worker holds **two** tokens: read and write on its own bucket, read only on the assets bucket. It never writes the assets bucket. The API copies a finished result across, and only keys inside the job's own folder (`users/{userId}/garments/{garmentId}/` and the avatar and try-on equivalents); a result naming any other key fails the job with `RESULT_KEYS_INVALID`, and a key the worker never wrote fails it with `RESULT_ASSET_MISSING`. Body photos stage in the worker bucket under `tmp/body-photos/`.
- Key paths embed ids so `user:purge` is a prefix delete (`users/{userId}/`) — cheap and complete.

---

## 7. Redis Key Namespaces

| Namespace | Example | TTL | Owner |
|---|---|---|---|
| `bull:{queue}:*` | `bull:garment:…` | managed by BullMQ | BullMQ — never touch manually |
| `cache:wardrobe:{userId}:*` | `cache:wardrobe:usr_1:list:p1` | 5 min | Wardrobe module (invalidate on any garment mutation) |
| `cache:weather:{lat},{lon}` | `cache:weather:6.93,79.86` | 6 h (fresh until MET Norway's `Expires`, then revalidated with `If-Modified-Since`) | Outfit event suggestions; one entry per ~1 km cell holds the whole forecast (coordinates rounded to 2 decimals) |
| `cache:suggestions:{userId}:{date}` | — | until local midnight | Outfit module |
| `rl:http:{throttler:key}` | `rl:http:{default:3f2a…}` (+ `…:block` while blocked) | the route's window; the block lasts `blockDuration` | HTTP rate limiting (`RedisThrottlerStorage`): one atomic Lua script per request (fixed window), over a dedicated no-offline-queue connection, so every API instance shares the same limits; `key` is the throttler guard's hashed route + client. Falls back to per-process counters while Redis is unhealthy (circuit breaker, 5 s cooldown). Per-IP limits need `TRUST_PROXY_HOPS` (1 behind nginx) or every client shares one counter. `THROTTLE_STORAGE=memory` keeps counters per process (tests) |
| `rl:{scope}:{id}` | `rl:login-fail:{userId}` (per-account login-failure counter backing `AuthService`'s exponential backoff) | window-sized | Reserved for non-HTTP limiters |
| `idem:{userId}:{key}` | `idem:usr_1:9d2f…` | 120 s while in progress, then 24 h | Idempotency-Key dedupe (`API_DESIGN.md` §1). JSON `{ state: 'in_progress' \| 'done', fingerprint, token?, body? }` (`token` = the claiming request's random id, only on `in_progress`); the fingerprint is a sha256 of method + url + body + uploaded file bytes |
| `auth:rt-family:{familyId}` | — | = refresh TTL | Refresh-token reuse detection (`SECURITY.md` §2.1) |
| `auth:blacklist:{jti}` | — | = remaining token TTL | **Not used (deferred).** Access-token revocation for account deletion is a database `isActive` check in `JwtStrategy`; a jti blacklist is only needed if single-token revocation (logout-all, compromise) is built |
| `auth:verify:{userId}` | `auth:verify:usr_1` | 24 h | Email verification token hash (`SECURITY.md` §2.4) |
| `auth:pwreset:{userId}` | `auth:pwreset:usr_1` | 30 min | Password reset token hash (`SECURITY.md` §2.4) |

Never store a value in Redis without a TTL. Upstash bills per command and per byte — unbounded keys are a silent cost leak.

---

## 8. Contract Change Checklist

Any PR touching `packages/types/contracts.ts` must:

1. Bump `CONTRACT_VERSION` per SemVer rules (`REPOSITORY_MANAGEMENT.md` §6.2 — additive = minor, breaking = major + rollout dance).
2. Update **this document's** registry tables/examples in the same PR.
3. Carry the `cross-repo` label and link the sibling `serendeva-ai` issue.
4. Pass the `contract-check` CI job in both repos before either side deploys.
