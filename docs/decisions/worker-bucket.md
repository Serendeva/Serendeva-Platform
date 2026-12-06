# A separate bucket for the AI worker (BL-140)

**Status:** accepted 2026-11-30 (owner chose the full split across both repositories). **Issue:** #230.

## Problem

Cloudflare R2 scopes an API token to whole buckets, never to a folder. The worker's token (`serendeva-staging-worker`) is
Object Read & Write on the one bucket the API also uses. The rule "the worker may only touch `users/`, `vendors/` and
`tmp/`" (`CONTRACTS_AND_EVENTS.md` §6) is therefore enforced by the worker's own code, not by R2. A worker host that is
compromised, or a bug in the worker, can read, overwrite and delete **every** user's files and every data export.

A second weakness sits on the API side. The result schemas accept any string as a key (`z.string()`), and only the
try-on handler checks that the keys sit in the job's own folder. A worker that names `users/<someone else>/…/processed.png`
as its output makes the API store and later sign that key.

## Decision

Two buckets, three credentials.

| Bucket | Holds | API credential | Worker credential |
| --- | --- | --- | --- |
| **assets** (`serendeva-assets`, today `serendeva-staging`) | Everything the clients see: `users/`, `vendors/`, `tmp/exports/` | Read & Write | **Read only** |
| **worker** (new, `serendeva-worker`) | What the worker is working on: `tmp/body-photos/`, and results waiting to be promoted | Read & Write | Read & Write |

- The worker **never writes to the assets bucket**. It reads inputs from it (garment originals, processed garments,
  avatar meshes) with a read-only token and writes every output to the worker bucket with a second token. The worker
  token that can write is useless against user data.
- The API **promotes** a result: when a job completes it checks that every key the worker returned lies inside the job's
  own folder, copies those objects from the worker bucket into the assets bucket (one `CopyObject` each, the API's
  token reads and writes both buckets), and only then marks the entity ready. The database therefore never points at a
  key that is not in the assets bucket, and the clients and the other ~19 `StorageService` call sites are unchanged.
- **Body photos go straight to the worker bucket.** The API stages them there, the worker reads and deletes them, as
  before (`DATA_LIFECYCLE.md` §3). They no longer share a bucket with anything a client can fetch.
- **The key scheme does not change.** Keys are the same strings in both buckets, so no job payload, no result envelope and
  no `contractVersion` changes. The routing rule lives in the worker: `tmp/…` is read from the worker bucket, everything
  else from the assets bucket.

## The ownership check (the part that makes the split real)

Copying whatever keys a worker names would let a compromised worker overwrite any object in the assets bucket through the
API's own credential, which would remove the benefit. So each result handler declares the **folder** a job owns and the
**keys** it returned, and the API refuses the result when a key is outside the folder (or contains `..`, `//` or a
backslash):

| Job | Folder | Keys |
| --- | --- | --- |
| `garment:process` | `users/{userId}/garments/{garmentId}/` | `processedImageKey`, `thumbnailKey` |
| `avatar:generate` | `users/{userId}/avatar/{avatarId}/` | `meshKey`, `thumbnailKey` |
| `avatar:render-try-on` | `users/{userId}/outfits/{outfitId}/try-on/{jobId}/` | `previewKey`, `sceneKey`, `thumbnailKey` |

A refused result **fails the job** (`RESULT_KEYS_INVALID`, not retryable) and copies nothing. A source object that is not
in the worker bucket fails it too (`RESULT_ASSET_MISSING`). A storage outage is **not** a verdict on the job: the error
propagates, the signed callback answers 5xx and the worker retries, and the recovery path in `applyWorkerReturn` picks the
result up again. The copy runs in `JobResultService.handle`, before the database transaction (never an S3 call inside a
Prisma transaction), so the duplicate-delivery and lost-race rules are unchanged. Copying is idempotent: a second delivery
copies the same bytes again.

## Rollout

`R2_WORKER_BUCKET_NAME` is optional. When it is unset or equals `R2_BUCKET_NAME`, the API runs as before with one bucket:
the ownership check still runs (it costs nothing and closes the hole today), the copy is skipped, and nothing else moves.
The split turns on when the owner creates the second bucket and sets the variables on both hosts. The worker side is the
same: `R2_ASSETS_BUCKET_NAME` and a second read-only credential, with the old single-bucket behaviour when unset.

**The switch itself is one coordinated step, not a rolling one.** The two sides must agree on where results and body
photos live, and there is no fallback for a mismatch:

- API on two buckets, worker still on one: the worker writes its results into the assets bucket, the API looks for them
  in the worker bucket and fails every job `RESULT_ASSET_MISSING`; body photos are staged in the worker bucket, where
  the old worker does not read.
- Worker on two buckets, API still on one: results sit in the worker bucket, and with one bucket the API copies nothing,
  so the entity goes ready with keys that do not exist in the assets bucket; body photos are staged in the assets bucket,
  where the new worker does not read.

So wait until no job is queued or running, then change both hosts and restart them together. Nothing is in production
yet, so there is nothing to drain today.

## Cleanup

- After a promotion has committed, the API deletes the staged source objects (best effort).
- Anything that is left (a failed job, a crash between the copy and the delete) ages out: the nightly
  `assets:sweep-orphans` job deletes objects older than 24 hours in the worker bucket, and `tmp/body-photos/` keeps its
  existing rule there. A lifecycle rule (expire after 1 day) on the worker bucket is the production backstop.
- `user:purge` deletes `users/{id}/` and `tmp/body-photos/{id}/` in the worker bucket as well as the assets bucket.

## What this does not fix

- The worker's **read-only** token can still read the whole assets bucket, including `tmp/exports/` (data exports) and
  every user's photos. R2 cannot narrow that to a folder. The split removes the worker's power to write and delete
  there; reading stays possible. Keeping `tmp/exports/` out of the worker's reach would need a third bucket and is not
  done here. Body photos in flight are, by design, readable and deletable by the worker (it must process them), but
  they are the only user data it can delete.
- Staging results in a second bucket adds one copy per output object and a short delay before the entity becomes ready.
- The old single-bucket tokens (`serendeva-staging-api`, `serendeva-staging-worker`) still exist until the owner revokes
  them (#227).

## Local development

`pnpm rig:up` now starts a local S3 server (RustFS) with both buckets and three users whose policies match the table, so the split is enforced
locally by a real S3 server and no Cloudflare token is needed. The rig test proves the policies: the worker's write token
cannot write to the assets bucket, its read token cannot write or delete, and a result that names another user's key is
refused. Cross-bucket `CopyObject` and token scoping on **real R2** are not verified here.

## Production steps left for the owner

1. Create the bucket `serendeva-worker` (private) and add a 1-day expiry lifecycle rule.
2. Create three tokens: API (Object Read & Write on both buckets), worker-read (Object Read on the assets bucket), worker-write (Object Read & Write on the worker bucket). Revoke the two old ones (#227).
3. API host: set `R2_WORKER_BUCKET_NAME=serendeva-worker`. Leave `R2_BUCKET_NAME` as it is (the assets bucket).
4. Worker host (`Serendeva-AI`): set `R2_BUCKET_NAME=serendeva-worker` with the worker-write token in `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY`, and `R2_ASSETS_BUCKET_NAME=serendeva-assets` with the worker-read token in
   `R2_ASSETS_ACCESS_KEY_ID` and `R2_ASSETS_SECRET_ACCESS_KEY`. The worker refuses to start if the two buckets or the two
   access keys are the same.
5. Switch both hosts together, with no job queued or running (see Rollout): stop the worker, set the variables on both
   hosts, start the API, then the worker. Do not run one side on two buckets and the other on one.
