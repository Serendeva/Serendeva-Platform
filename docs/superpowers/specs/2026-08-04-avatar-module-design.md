# Avatar Module — Design

**Owner:** Dimath (`avatar`, wk7-8 per `AGENTS/WORKLOAD_DISTRIBUTION.md`). **Status:** approved, pending implementation plan.

## Goal

Avatar CRUD + the `avatar:generate` async pipeline: from either uploaded body photos (front/side) or an existing `BodyMetrics` row, enqueue avatar generation and land the resulting mesh/thumbnail on the `Avatar` row — idempotently, via the same shared `JobResultService` state machine `wardrobe` established. This is the `avatar:generate` schema's (published in the 2026-08-04 contract pipeline) first real producer/consumer.

## Cross-team dependency note

Umaya's `user` module (profile + `BodyMetrics` CRUD, `AGENTS/TEAM_WORKLOAD.md` wk3-4) is not built yet — `apps/api/src/modules/user/` is a stub, same state `avatar`/`outfit` are in. This module does **not** block on it:

- **Photo-based generation** (`bodyPhotoKeys` in the contract payload) needs no `BodyMetrics` row at all — the worker measures and generates in one job.
- **Metrics-based generation** reads the `BodyMetrics` Prisma table directly via this module's own `PrismaService` (no call into a `UserService` that doesn't exist) — the same no-cross-module-call pattern `wardrobe` uses for its own tables. The row is simply empty until Umaya's endpoint ships; nothing here needs rework when it does.
- `skinTone` similarly comes straight from the `User` row's `skinTone` column (`DATABASE_SCHEMA.md` L154), not from a `UserService`.

## Non-goals

- **`POST /avatar/try-on`.** Its job type (`avatar:try-on` or similar) does not exist anywhere in the canonical registry (`CONTRACTS_AND_EVENTS.md` §2.1 lists only `avatar:generate` under the `avatar` queue) — no payload/result Zod schema, no R2 key path, no Prisma table for the "previously rendered try-ons ... cached" behavior `API_DESIGN.md` §5 describes. This is new contract surface, not existing-contract consumption, and is cross-repo (the worker side is Chamath's). Deferred to its own spec once that contract is designed.
- **`Idempotency-Key` header support** (`API_DESIGN.md` §2, "avatar create" listed as a candidate). `wardrobe`'s `POST /wardrobe/garments` didn't implement this either (grepped — no `idem:` usage anywhere in `apps/api/src`) — staying consistent with that precedent rather than introducing it unilaterally in this module.
- **Real cross-repo test against `serendeva-ai`.** Same deferred scope as `wardrobe` — schemas are drift-checked in CI (`contract-check` step), not live-tested against a real worker.

## Architecture

```
apps/api/src/modules/avatar/
  avatar.module.ts
  avatar.controller.ts          # POST/GET/DELETE /avatar
  avatar.service.ts             # create-or-regenerate, get, delete
  avatar-result.handler.ts      # implements JobResultHandler for 'avatar:generate'
  dto/
    create-avatar.dto.ts
    avatar-response.dto.ts
  exceptions/avatar.exceptions.ts
  __tests__/
```

No changes needed to `infrastructure/queue/` or `modules/jobs/` — `JobResultService`, `JobResultHandler` interface, `QueueEventsListener`, and the internal callback route are all shared infra already built for `wardrobe` (`docs/superpowers/specs/2026-07-31-wardrobe-module-design.md`). `AvatarResultHandler` registers itself into the same `JOB_RESULT_HANDLERS` multi-provider the way `GarmentResultHandler` does.

## Avatar create/read/delete

- **`POST /avatar`** (multipart, both fields optional) — controller uses `@UseInterceptors(FileFieldsInterceptor([{ name: 'frontPhoto', maxCount: 1 }, { name: 'sidePhoto', maxCount: 1 }], { limits: { fileSize: 10 * 1024 * 1024 } }))` (two independent optional files, unlike wardrobe's single `image` field). `AvatarService.createOrRegenerate`:
  1. Load existing `Avatar` row (`findUnique` by `userId` — unique per user). If `status === 'GENERATING'` → `409 AVATAR_NOT_READY` (existing registry code, reused for the regenerate-conflict case too — "still processing" fits both). This *is* the concurrency guard; there's no garment-style per-user job count quota needed since only one `Avatar` row can ever exist per user.
  2. Validate input: `frontPhoto` present, **or** an existing `BodyMetrics` row for the user (`prisma.bodyMetrics.findUnique`). Neither → `400` (`BadRequestException`, matching wardrobe's missing-image-field pattern — no new error code).
  3. Upsert `Avatar` row (`status: GENERATING`) — record-before-upload (`DATA_LIFECYCLE.md` §2), works for both first-generation (create) and regenerate (update) via `prisma.avatar.upsert({ where: { userId } })`.
  4. Create `ProcessingJob` row (`type: 'avatar:generate'`, `entityId: avatar.id`, `entityType: 'avatar'`) to obtain `job.id`.
  5. If photos given: `storageService.uploadSanitized` each to `tmp/body-photos/{userId}/{job.id}/{front,side}.jpg` — same magic-byte + `sharp` sanitize pipeline as every other upload, transient prefix per `DATA_LIFECYCLE.md` §1 (never the permanent `users/{userId}/avatar/...` prefix, which is worker-written mesh/thumbnail only).
  6. Build the `avatarGenerateDataSchema` payload: `avatarId: avatar.id`, `measurements` — `Record<string, number>`, keys renamed to the `heightCm`/`chestCm`/`waistCm`/`hipsCm`/`shoulderWidthCm`/`armLengthCm`/`inseamCm`/`neckCircCm` convention `body:measure`'s result schema already uses (§3.4), sourced from the matching `BodyMetrics` columns (`height`/`chest`/`waist`/.../`neckCirc`); `weight`/`footLength`/`footWidth` are dropped (not part of the avatar mesh input), `{}` when photo-only. `skinTone: user.skinTone ?? null`, `bodyPhotoKeys` from step 5 or `null`.
  7. Update the `ProcessingJob.payload` with the final payload, update `avatar.jobId`; `queueService.enqueue('avatar', 'avatar:generate', job.id, payload)`.
  8. Return `202` with the `Avatar` row (status `GENERATING`).
  9. Any failure mid-sequence (upload error, etc.) → `Avatar.status = FAILED` + `errorMessage`, rethrow (mirrors wardrobe's catch-and-mark-failed).
- **`GET /avatar`** — `findUnique` by `userId`; `404 AVATAR_NOT_FOUND`-equivalent if none (new exception, `AvatarNotFoundException` — no matching registry row exists yet for a bare "no avatar" case since the doc's error table only has `AVATAR_NOT_READY`/`AVATAR_GENERATION_FAILED`; this adds `AVATAR_NOT_FOUND` (404) as an additive registry entry, same style as `GARMENT_NOT_FOUND`). Response DTO signs `meshKey`/`thumbnailKey` into `meshUrl`/`thumbnailUrl` (never leaks raw R2 keys), matches the shape in `API_DESIGN.md` §5.
- **`DELETE /avatar`** — `storageService.deletePrefix(\`users/${userId}/avatar/${avatarId}/\`)` **then** `prisma.avatar.delete` (`DATA_LIFECYCLE.md` §5 ordering). 404 if no avatar exists.

## `AvatarResultHandler` (`avatar:generate`)

- **`onCompleted(tx, job, result)`**: validates against `avatarGenerateResultSchema`, updates the `Avatar` row (`meshKey`, `thumbnailKey`, `polyCount`, `fileSize: result.fileSizeBytes`, `status: READY`, `processedAt: now()`). No confidence-threshold gate — unlike garment classification, the avatar result carries no confidence score to gate on. `result.photosDeleted` is logged, not persisted (no schema column for it — nothing to write). Returns `{ entityId: avatarId }`.
- **`onFailed(tx, job, error)`**: `Avatar.status = FAILED`, `errorMessage: error.message`. Returns `{ entityId: avatarId }`.
- Same `requireEntityId` explicit-throw guard as `GarmentResultHandler` (a null `entityId` on an `avatar:generate` job is a data-integrity bug upstream, not a case to silently tolerate).

## Error handling

- New exceptions (`avatar.exceptions.ts`): `AvatarNotFoundException` (404, new additive `AVATAR_NOT_FOUND` code), `AvatarGenerationInProgressException` (409, reuses existing `AVATAR_NOT_READY`). Both follow the existing `HasErrorCode` pattern from `wardrobe.exceptions.ts`.
- `JobResultService` handling is entirely unchanged/shared — no avatar-specific idempotency logic needed.

## Testing

- **Unit:** `avatar.service.spec.ts` (mocked Prisma/Storage/Queue) — photo-based create, metrics-based create (seeded `BodyMetrics` fixture), neither-input-present rejection (400), regenerate-while-`GENERATING` rejection (409), successful regenerate-while-`READY`/`FAILED`, get, delete (asserts R2-prefix-delete-then-row order). `avatar-result-handler.spec.ts` — completed/failed transitions, missing-`entityId` guard.
- **E2E** (real Postgres + Redis, no live R2/worker, mirrors `wardrobe.e2e-spec.ts`):
  - Photo-based create → `202`, `Avatar.status === 'GENERATING'`.
  - Metrics-based create: insert a `BodyMetrics` row directly via Prisma in the test setup (standing in for Umaya's not-yet-built endpoint), `POST /avatar` with no files → `202`.
  - `QueueEvents` round-trip: in-process BullMQ `Worker` stub on the `avatar` queue returns a canned `avatarGenerateResultSchema` result; assert `Avatar` lands `READY` with expected fields.
  - Callback round-trip: real HMAC-signed `POST /internal/jobs/:jobId/callback`, same assertions as the `QueueEvents` path.
  - Regenerate conflict: second `POST /avatar` while first is still `GENERATING` → `409`.
  - Delete: `storageService.deletePrefix` called with the right prefix before the row disappears.
