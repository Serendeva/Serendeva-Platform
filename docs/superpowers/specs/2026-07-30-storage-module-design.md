# Storage Infra (R2 Upload Pipeline) — Design

**Owner:** Dimath (`storage` infra, wk3-4 per `AGENTS/WORKLOAD_DISTRIBUTION.md`). **Status:** approved, pending implementation plan.

## Goal

Turn the Phase-0 `StorageService` placeholder (`apps/api/src/infrastructure/storage/storage.service.ts`) into a real Cloudflare R2 (S3-compatible) upload pipeline: magic-byte validation, `sharp` re-encode (EXIF/GPS strip + orientation normalize), signed GET URLs, and prefix delete — the primitives every future upload-taking module (`wardrobe` wk5-6, `avatar` wk7-8, `user`/body-metrics) will call.

## Non-goals

- **No HTTP endpoints of its own.** `API_DESIGN.md` has no bare `/storage` routes — uploads always ride inside a feature endpoint's `multipart/form-data` body (`POST /wardrobe/garments`, `POST /avatar`, `POST /users/me/body-metrics/detect`). This module is infra consumed by controllers, not a controller itself.
- **No Multer wiring / `FileInterceptor` config.** That belongs to whichever controller consumes an upload (wardrobe wk5-6 etc.) — this module receives an already-buffered `Express.Multer.File` and doesn't care how it got buffered.
- **No DB writes.** `record-before-upload` ordering (`DATA_LIFECYCLE.md` §2) is the *caller's* responsibility (create the `Garment` row first, then call `uploadSanitized`) — confirmed by the exact interface already specified in `CODE_STANDARDS.md` §3.3. `StorageService` never touches Prisma.
- **No local R2 emulator (MinIO etc.).** No such service exists in `docker-compose.yml` today and none is being added. Testing is unit-level only, with the S3 client mocked — no live bucket hit in this repo's test suite.
- **No re-upload/replace-orphan cleanup.** If a caller re-uploads a garment photo in a different format, the old key becomes orphaned until that caller explicitly deletes it — that's the wardrobe module's job when it lands, not this one's.

## Architecture

```
apps/api/src/infrastructure/storage/
  storage.service.ts       # REWRITE — orchestrates: validate -> sanitize -> put/get/delete
  storage.module.ts        # MODIFY — provide S3_CLIENT via factory, keep @Global()
  storage.exceptions.ts    # NEW — FileTooLargeException, InvalidFileTypeException
  image-sanitizer.ts        # NEW — pure functions, no DI, no I/O
  __tests__/
    image-sanitizer.spec.ts
    storage.service.spec.ts
apps/api/src/config/storage.config.ts   # unchanged (already reads R2_* env vars)
```

`S3Client` is provided behind an `S3_CLIENT` DI token via a `useFactory` provider (same pattern as `EMAIL_SERVICE` in the auth module) — `StorageService` depends on the token, not the concrete SDK class, so tests substitute a fake `{ send: vi.fn() }` with zero AWS SDK mocking machinery. The factory throws at Nest bootstrap if any required R2 config value (`endpoint`, `accessKeyId`, `secretAccessKey`, `bucket`) is empty — fail loud at boot, same precedent as the existing `DATABASE_URL` fail-fast fix, rather than a confusing SDK error on the first real upload in prod.

New dependencies: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `sharp`, `file-type`. New devDependency: `@types/multer` (for the `Express.Multer.File` type — currently unresolved since nothing imports it yet).

## Components

### `image-sanitizer.ts` (pure functions)

- **`validateUpload(file: Express.Multer.File): 'jpeg' | 'png' | 'webp'`** — throws `FileTooLargeException` if `file.buffer.length > 10 * 1024 * 1024`; throws `InvalidFileTypeException` if `file-type`'s sniffed magic bytes aren't JPEG/PNG/WebP, or if the buffer is empty (`file-type` returns `undefined` on empty input — checked explicitly rather than falling through to a `sharp` decode crash). Returns the detected format so the caller doesn't re-sniff it.
- **`sanitizeImage(buffer: Buffer, detectedFormat: 'jpeg' | 'png' | 'webp'): Promise<Buffer>`**:
  1. Read with `sharp(buffer, { limitInputPixels: 8192 * 8192, animated: true })` — the pixel limit rejects decompression-bomb-shaped inputs (huge declared dimensions, tiny compressed payload) before a full decode; `animated: true` is required for `sharp`/libvips to report `pages` on multi-frame WebP/APNG at all (without it, an animated file silently decodes as its first frame only).
  2. Read `metadata()`; throw `InvalidFileTypeException` if `pages > 1` (animated) or `width`/`height` outside 300–8192 px.
  3. `.rotate()` to bake in EXIF orientation, then re-encode with the matching encoder for `detectedFormat` (`.jpeg()` / `.png()` / `.webp()`) — re-encoding without `.withMetadata()` strips EXIF/GPS/XMP as a side effect, and keeps the original format rather than forcing a canonical conversion (matches the `original.{jpg|png|webp}` key-scheme entry in `CONTRACTS_AND_EVENTS.md` §6).
  4. Any `sharp` decode error (magic bytes were valid but the body is truncated/corrupted past the header) is caught and rethrown as `InvalidFileTypeException` — a bad upload is always a 400, never an unhandled 500.

### `storage.exceptions.ts`

Reuses the existing registry rows — no new error codes needed:
- `FileTooLargeException` → 400 / `FILE_TOO_LARGE`
- `InvalidFileTypeException` → 400 / `FILE_INVALID_TYPE` (covers magic-byte mismatch, disallowed format, out-of-range dimensions, animated images, and corrupted bodies — all "this isn't an acceptable image" in one bucket)

### `StorageService`

- **`uploadSanitized(file: Express.Multer.File, keyPrefix: string): Promise<string>`** — asserts `keyPrefix` matches `/^[a-zA-Z0-9/_-]+$/` (defense-in-depth: callers build prefixes from cuids today, not raw user input, but this closes the class of mistake for free) → `format = validateUpload(file)` → `sanitizeImage(file.buffer, format)` → key = `` `${keyPrefix}.${format === 'jpeg' ? 'jpg' : format}` `` → `PutObjectCommand` with `Cache-Control: private, max-age=0` → returns the key.
- **`getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string>`** — `@aws-sdk/s3-request-presigner`'s `getSignedUrl` against a `GetObjectCommand`. Pure crypto operation — does not verify the key actually exists in the bucket (expected; the DB is the source of truth for keys, per `DATABASE_SCHEMA.md` §3.6).
- **`deleteObject(key: string): Promise<void>`** — single `DeleteObjectCommand`.
- **`deletePrefix(prefix: string): Promise<void>`** — loops `ListObjectsV2` on the continuation token (max 1000 keys/page) and batches `DeleteObjectsCommand` calls in chunks of ≤1000 — both are hard S3 API caps, and a real user's `users/{userId}/` prefix can exceed 1000 objects at account-deletion time (multiple keys per garment × many garments). No-ops cleanly if the prefix matches zero objects.

`isConfigured()` from the Phase-0 stub is dropped — grepped the codebase, it has zero callers.

## Error handling

Validation failures throw before any network call reaches R2. `StorageService` never swallows an S3 SDK error — it propagates to the global exception filter, which shapes the standard `{ success: false, error: {...} }` envelope. No retry logic lives here: that's the caller's concern for user-facing requests (a failed upload just fails the request) and BullMQ's concern for worker-side job retries — this module doesn't know about jobs.

## Testing

- **`image-sanitizer.spec.ts`** — pure-function tests, no mocks: valid JPEG passes through unchanged in format; oversized buffer rejected; a `.exe` renamed to `.jpg` rejected via magic-byte sniffing (not extension); a crafted huge-dimension/tiny-payload PNG rejected via `limitInputPixels` without hanging or OOMing the test process; an animated WebP rejected; output buffer has no EXIF/GPS block (assert via `sharp(output).metadata()` after sanitizing a fixture with known EXIF GPS tags).
- **`storage.service.spec.ts`** — fake `S3_CLIENT` (`{ send: vi.fn() }`), asserts: `uploadSanitized` calls the sanitizer before sending `PutObjectCommand`, the returned key matches `` `${keyPrefix}.${ext}` ``, `Cache-Control` header is set; `getSignedUrl`/`deleteObject` build the expected commands; `deletePrefix` paginates correctly against a faked multi-page `ListObjectsV2` response (>1000 simulated keys) and no-ops on an empty listing; malformed `keyPrefix` (e.g. containing `../`) is rejected before any `send` call.

## Out-of-scope edge cases (documented, not coded here)

- Multer's own `limits.fileSize` + the assumption that `file.buffer` exists (memory storage, not disk storage) — wk5-6 controller wiring's responsibility, not this module's.
- A re-upload that changes format (`original.jpg` → `original.png`) orphans the old key until the caller explicitly deletes it — wardrobe module's job when it lands.
- `deletePrefix` racing a concurrent write mid-deletion (a job finishes and writes a new object under a prefix that's simultaneously being purged) — inherent to eventual consistency; `DATA_LIFECYCLE.md` §5's nightly orphan reconciler is the documented safety net for this class of race, not something this module solves synchronously.
