# AI job fixture provenance

Fixtures in this directory are intended to be captured by running actual platform producer code through
the real `QueueService.enqueue()` implementation. They are captured at the call boundary to BullMQ's
`Queue.add()`.

For `garment-process.json`, capture without overwriting an existing fixture:

```sh
pnpm --filter @serendeva/api capture:garment-process-fixture
```

If replacing an existing capture is deliberate, use the explicit overwrite command:

```sh
pnpm --filter @serendeva/api capture:garment-process-fixture:overwrite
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
