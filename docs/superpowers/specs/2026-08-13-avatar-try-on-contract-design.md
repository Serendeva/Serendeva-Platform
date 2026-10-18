# Avatar Try-On Contract Design

## Scope

Define the cross-repo contract for `POST /avatar/try-on` before implementing the API endpoint or worker. This closes the deferred surface from the avatar module without adding runtime behavior in this PR.

## Decisions

- REST route stays `POST /avatar/try-on`.
- BullMQ job type is `avatar:render-try-on`, not `avatar:try-on`, because job types are commands and must follow `<domain>:<imperative-verb>`.
- Queue is `avatar`; MVP concurrency remains 1 because avatar generation and try-on rendering both contend for heavy 3D/VTO worker capacity.
- The API snapshots all worker input into the job envelope. The worker receives avatar mesh key, outfit id, and outfit item asset projections; it never queries the platform database.
- The worker returns R2 keys only. API responses and WebSocket payload readers mint signed URLs at read time.
- `previewKey` is required. `sceneKey` and `thumbnailKey` are nullable so the same contract supports a 2D VTO provider first and full 3D scene output later.
- Try-on artifacts use `users/{userId}/outfits/{outfitId}/try-on/{jobId}/...` so results are private, user-purgeable, and uniquely tied to the processing job.

## Preconditions For The Future Endpoint

- Missing avatar: `AVATAR_NOT_FOUND`.
- Avatar not `READY` or missing `meshKey`: `AVATAR_NOT_READY`.
- Missing outfit or outfit not owned by the caller: `OUTFIT_NOT_FOUND`.
- Outfit with no renderable item assets: `OUTFIT_NOT_READY`.
- Existing active job for the same user/avatar/outfit: `JOB_ALREADY_ACTIVE`.

## Cache Shape

The endpoint should return `202` when it enqueues `avatar:render-try-on`. It may return `200` only when it can prove the cached render matches the same user, avatar, outfit, and content version. The durable cache table is still an API/DB implementation task; the contract PR defines the payload/result shape that table will store.

Recommended cache record fields:

- `userId`
- `avatarId`
- `outfitId`
- `contentHash`
- `previewKey`
- `sceneKey`
- `thumbnailKey`
- `jobId`
- `createdAt`
- `updatedAt`

`contentHash` should include at least `avatar.updatedAt`, `avatar.meshKey`, `outfit.updatedAt`, and the ordered outfit item asset keys. A changed garment image, outfit composition, or regenerated avatar must miss cache.

## Verification

This PR should verify:

- `@serendeva/types` parses the new data/result examples.
- The generated JSON Schema includes `avatarRenderTryOnData`, `avatarRenderTryOnResult`, and `avatar:render-try-on`.
- Contract docs and generated schemas remain in sync.
