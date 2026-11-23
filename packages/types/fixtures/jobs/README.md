# AI job fixture provenance

Fixtures in this directory are intended to be captured by running actual platform producer code through
the real `QueueService.enqueue()` implementation. They are captured at the call boundary to BullMQ's
`Queue.add()`.

## Current coverage

Five job types have genuine producer-generated fixtures, registered in
`packages/types/src/__tests__/job-fixtures.spec.ts`:

| Job type | Fixture | Coverage |
| --- | --- | --- |
| `garment:process` | `garment-process.json` | Producer-captured envelope and schema validation |
| `avatar:generate` | `avatar-generate.json` | Producer-captured envelope and schema validation |
| `avatar:render-try-on` | `avatar-render-try-on.json` | Producer-captured envelope and schema validation |
| `outfit:recommend` | `outfit-recommend.json` | Producer-captured envelope and schema validation |
| `body:measure` | `body-measure.json` | Producer-captured envelope and schema validation |

The remaining two job data schemas are covered by schema tests, but have no producer-captured fixture:

| Job type | Status | Evidence and work needed to unblock capture |
| --- | --- | --- |
| `garment:generate-3d` | Unavailable: no verified platform producer is implemented | `garmentGenerate3dDataSchema` is tested in `contracts.spec.ts`. Implement a platform producer that obtains the garment's processed image key and required length/width measurements, enqueues through `QueueService`, and has producer tests; then capture its `Queue.add()` arguments. |
| `catalog:process` | Unavailable: no verified platform producer is implemented | `catalogProcessDataSchema` is tested in `contracts.spec.ts`. Implement the vendor catalog processing producer and its source data flow, enqueue through `QueueService`, and add producer tests; then capture its `Queue.add()` arguments. |

Queue-name mappings, contract schemas, documentation examples, and schema-valid examples do not establish that a platform producer exists. No JSON example is being presented as a captured fixture for these two jobs. The fixture validation suite asserts that only the five verified captures are registered.

For `garment-process.json`, capture without overwriting an existing fixture:

```sh
pnpm --filter @serendeva/api capture:garment-process-fixture
```

If replacing an existing capture is deliberate, use the explicit overwrite command:

```sh
pnpm --filter @serendeva/api capture:garment-process-fixture:overwrite
```

For `avatar-generate.json`, the corresponding commands are:

```sh
pnpm --filter @serendeva/api capture:avatar-generate-fixture
pnpm --filter @serendeva/api capture:avatar-generate-fixture:overwrite
```

For `avatar-render-try-on.json`, use:

```sh
pnpm --filter @serendeva/api capture:avatar-render-try-on-fixture
pnpm --filter @serendeva/api capture:avatar-render-try-on-fixture:overwrite
```

For `outfit-recommend.json`, use:

```sh
pnpm --filter @serendeva/api capture:outfit-recommend-fixture
pnpm --filter @serendeva/api capture:outfit-recommend-fixture:overwrite
```

For `body-measure.json`, use:

```sh
pnpm --filter @serendeva/api capture:body-measure-fixture
pnpm --filter @serendeva/api capture:body-measure-fixture:overwrite
```

The command runs `WardrobeService.createGarment()` with synthetic Prisma, storage and image test doubles,
then uses the real `QueueService` to form the envelope. Only the BullMQ `Queue` class is mocked; its
`add()` call records the queue name, job name, options and exact envelope argument.

This is a producer-generated payload passed to `Queue.add()`. No Redis persistence occurred, and no AI
worker received or processed the job. All user, trace, job and object-key values are synthetic; no real
R2 or staging service is accessed.

**Normalization policy:** the capture asserts that `QueueService` generated a valid ISO timestamp between
the start and end of the producer call, then stores `enqueuedAt` as `2026-01-01T00:00:00.000Z` so the
fixture is stable. This changes only the clock value, not its format or presence. Contract version and
payload fields are not normalized. User, trace, job and garment IDs come from deterministic synthetic
arguments/test doubles and are asserted against the capture; they are not rewritten after capture. The
original-image key is asserted from the producer's user/garment IDs and storage-double result.

For `avatar-generate.json`, the command invokes `AvatarService.createOrRegenerate()` through the existing-
metrics path. Synthetic body metrics and skin tone are provided by Prisma test doubles; no body photos are
passed and the storage upload double is asserted unused. The expected measurement projection is asserted,
including that weight and foot measurements are omitted. The same timestamp and ID normalization policy
applies: only the validated `enqueuedAt` is replaced with the fixed fixture timestamp; all synthetic IDs,
skin tone and mapped measurement values are asserted and retained as generated.

For `avatar-render-try-on.json`, the command invokes `TryOnService.request()` with synthetic READY avatar,
outfit and garment rows. `buildTryOnInput()` runs as part of the real producer path, and the producer's
output/pose options and selected renderable garment item are asserted. The Prisma transaction, reads,
and job insert are test doubles; signed-URL storage is synthetic and is not used for this queued request.
Only the BullMQ `Queue` class is mocked at `add()`. The result is a producer-generated envelope at that
boundary, not evidence of Redis persistence or AI-worker receipt. Only the validated live `enqueuedAt` is
normalized; deterministic synthetic IDs and R2-shaped object keys are retained as generated.

For `outfit-recommend.json`, the command invokes the real `RecommendationInputService.build()` through
`RecommendationService.getDaily()` (which starts the run) and the real `QueueService.enqueue()`. Synthetic
Prisma rows supply one READY garment, skin tone, stored style/color preferences and one recent worn outfit;
the real preference parser, snapshot projection and date serialization produce the payload. The job row,
read queries, event emitter and view service are test doubles. No storage keys, photos, or body metrics are
read or sent. Only BullMQ's `Queue` is mocked at `add()`. The fixture is the generated envelope at that
boundary, not evidence of Redis persistence or AI-worker receipt. Only the validated live `enqueuedAt` is
normalized; deterministic synthetic IDs and snapshot values are retained as generated.

For `body-measure.json`, the command invokes the real `BodyDetectService.detect()` and real
`QueueService.enqueue()`. It passes two in-memory synthetic image files and a synthetic manual-height
record; the storage test double returns keys from the producer's real transient body-photo path without
uploading data externally. The generated keys, reference object and declared height are asserted. Only
BullMQ's `Queue` is mocked at `add()`. This records the actual producer-generated envelope at that call
boundary; it is not evidence of Redis persistence or AI-worker receipt. Only the validated live
`enqueuedAt` is normalized; deterministic synthetic IDs and payload values are retained as generated.
