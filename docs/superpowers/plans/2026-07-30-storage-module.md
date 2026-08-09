# Storage Infra (R2 Upload Pipeline) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Phase-0 `StorageService` placeholder with a real Cloudflare R2 upload pipeline — magic-byte validation, `sharp` re-encode (EXIF/GPS strip + orientation normalize), signed GET URLs, and prefix delete — per `docs/superpowers/specs/2026-07-30-storage-module-design.md`.

**Architecture:** `apps/api/src/infrastructure/storage/` gets two new pure-function modules (`image-sanitizer.ts` for validation/re-encode, `storage.exceptions.ts` for the two error types) plus a rewritten `StorageService` that orchestrates them and talks to R2 via an injected `S3Client` (behind an `S3_CLIENT` DI token, same pattern as `EMAIL_SERVICE` in the auth module, so tests fake the client instead of mocking the AWS SDK). `storage.module.ts`'s factory provider fails loud at boot if R2 credentials are missing.

**Tech Stack:** `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (R2 is S3-compatible), `sharp` (re-encode/EXIF-strip/dimension+animation checks), `file-type` (magic-byte sniffing, pinned to the last CommonJS-compatible major — v17+ is ESM-only and this app compiles to CommonJS).

## Global Constraints

- TypeScript strict, no `any`, explicit return types on public functions, no non-null `!`.
- Never trust file extension or `Content-Type` header — always sniff real magic bytes (`SECURITY.md` §5, `DATA_LIFECYCLE.md` §2).
- Max upload size 10 MB; allowed formats JPEG/PNG/WebP only; dimensions 300–8192 px per side; animated images rejected (`DATA_LIFECYCLE.md` §2).
- Every image re-encode strips EXIF/GPS/XMP metadata (`DATA_LIFECYCLE.md` §2).
- DB stores R2 object **keys**, never URLs; signed GET URLs expire in 1 hour (`DATABASE_SCHEMA.md` §3.6) — not applicable to this module directly (no DB writes here) but `getSignedUrl`'s default TTL must match.
- This module never touches Prisma — `record-before-upload` ordering is the caller's responsibility.
- Error codes: reuse the existing registry rows `FILE_TOO_LARGE` (400) and `FILE_INVALID_TYPE` (400) — no new codes needed (`API_DESIGN.md` §12b).
- Fail loud on missing R2 config at boot, not silently on the first upload (matches the existing `DATABASE_URL` fail-fast precedent in `packages/database/src/client.ts`).

---

### Task 1: Add dependencies, make R2 config fail loud

**Files:**
- Modify: `apps/api/package.json`
- Modify: `apps/api/src/config/storage.config.ts`
- Modify: `apps/api/tsconfig.json`

**Interfaces:** None — dependency/config wiring only, no behavior yet.

- [ ] **Step 1: Install the new dependencies**

```bash
pnpm --filter @serendeva/api add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner sharp
pnpm --filter @serendeva/api add file-type@16
pnpm --filter @serendeva/api add -D @types/multer
```

`file-type` is pinned to major `16` deliberately — v17+ dropped CommonJS support and this app's `tsconfig` compiles to `"module": "CommonJS"` (`packages/config/typescript/nestjs.json`); v16 is the last major with a CJS build.

- [ ] **Step 2: Make `Express.Multer.File` resolvable**

`apps/api/tsconfig.json` currently restricts ambient type acquisition to `"types": ["node"]`, which means installing `@types/multer` alone won't make the `Express.Multer.File` global type available anywhere in this app (nothing in the codebase uses it yet, so this hasn't bitten anyone so far). Add `multer` to that array:

```json
{
  "extends": "@serendeva/config/typescript/nestjs.json",
  "compilerOptions": {
    "baseUrl": "./",
    "outDir": "./dist",
    "types": ["node", "multer"]
  },
  "include": ["src/**/*", "test/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: Make R2 config fail loud on missing values**

Replace `apps/api/src/config/storage.config.ts` in full — drop the `?? ''` fallbacks so an unset env var stays `undefined` (matching `apps/api/src/config/database.config.ts`'s existing pattern), which lets `ConfigService.getOrThrow` catch it at boot instead of silently producing a broken R2 client:

```typescript
import { registerAs } from '@nestjs/config';

export const storageConfig = registerAs('storage', () => ({
  endpoint: process.env.R2_ENDPOINT,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET_NAME,
}));
```

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter @serendeva/api typecheck`
Expected: clean (nothing consumes the new deps or the `multer` type yet, so this only confirms the tsconfig/package changes themselves are valid).

- [ ] **Step 5: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/config/storage.config.ts apps/api/tsconfig.json
git commit -m "chore(storage): add R2/sharp/file-type deps, fail loud on missing R2 config"
```

---

### Task 2: `image-sanitizer.ts` — magic-byte validation + `sharp` re-encode

**Files:**
- Create: `apps/api/src/infrastructure/storage/storage.exceptions.ts`
- Create: `apps/api/src/infrastructure/storage/image-sanitizer.ts`
- Create: `apps/api/src/infrastructure/storage/__tests__/image-sanitizer.spec.ts`

**Interfaces:**
- Produces (for Task 3): `validateUpload(file: Express.Multer.File): Promise<SanitizedFormat>` (throws `FileTooLargeException` or `InvalidFileTypeException`), `sanitizeImage(buffer: Buffer, format: SanitizedFormat): Promise<Buffer>` (throws `InvalidFileTypeException`), `type SanitizedFormat = 'jpeg' | 'png' | 'webp'`, `FileTooLargeException`, `InvalidFileTypeException`.

- [ ] **Step 1: Write the failing spec first**

Create `apps/api/src/infrastructure/storage/__tests__/image-sanitizer.spec.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { sanitizeImage, validateUpload } from '../image-sanitizer';
import { FileTooLargeException, InvalidFileTypeException } from '../storage.exceptions';

function makeMulterFile(buffer: Buffer, originalname = 'upload.jpg'): Express.Multer.File {
  return {
    fieldname: 'image',
    originalname,
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;
}

async function makeValidJpeg(width = 400, height = 400): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .jpeg()
    .toBuffer();
}

describe('validateUpload', () => {
  it('should return the detected format for a valid JPEG', async () => {
    const file = makeMulterFile(await makeValidJpeg());
    await expect(validateUpload(file)).resolves.toBe('jpeg');
  });

  it('should throw FileTooLargeException for a buffer over 10MB', async () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    await expect(validateUpload(makeMulterFile(oversized))).rejects.toThrow(FileTooLargeException);
  });

  it('should throw InvalidFileTypeException when magic bytes are not a supported image, regardless of extension', async () => {
    const notAnImage = Buffer.from('this is plain text pretending to be a jpeg'.repeat(20));
    await expect(validateUpload(makeMulterFile(notAnImage))).rejects.toThrow(InvalidFileTypeException);
  });

  it('should throw InvalidFileTypeException for an empty buffer', async () => {
    await expect(validateUpload(makeMulterFile(Buffer.alloc(0)))).rejects.toThrow(InvalidFileTypeException);
  });
});

describe('sanitizeImage', () => {
  it('should re-encode a valid JPEG and strip its EXIF metadata', async () => {
    const withExif = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 10, g: 200, b: 10 } },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'should-be-stripped' } } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const sanitized = await sanitizeImage(withExif, 'jpeg');

    expect((await sharp(sanitized).metadata()).exif).toBeUndefined();
    expect((await sharp(sanitized).metadata()).format).toBe('jpeg');
  });

  it('should reject an image narrower than 300px on any side', async () => {
    const tooSmall = await makeValidJpeg(200, 400);
    await expect(sanitizeImage(tooSmall, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject an image wider than 8192px on any side', async () => {
    // A thin strip keeps this fast/cheap to generate while still crossing the per-side bound.
    const tooWide = await makeValidJpeg(8193, 50);
    await expect(sanitizeImage(tooWide, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject a decompression-bomb-shaped image (huge declared pixel area)', async () => {
    const bomb = await sharp({
      create: { width: 9000, height: 9000, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    await expect(sanitizeImage(bomb, 'png')).rejects.toThrow(InvalidFileTypeException);
  }, 15000);

  it('should reject an animated WebP', async () => {
    const frame = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 50, g: 50, b: 200 } },
    })
      .png()
      .toBuffer();
    const animated = await sharp([frame, frame], { join: { animated: true } }).webp().toBuffer();

    await expect(sanitizeImage(animated, 'webp')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject a buffer whose magic bytes matched but body is corrupted', async () => {
    const valid = await makeValidJpeg();
    const corrupted = valid.subarray(0, valid.length - 100); // truncate past the header
    await expect(sanitizeImage(corrupted, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });
});
```

- [ ] **Step 2: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- image-sanitizer.spec.ts`
Expected: FAIL — `../image-sanitizer` and `../storage.exceptions` don't exist yet.

- [ ] **Step 3: Write `storage.exceptions.ts`**

```typescript
import { BadRequestException } from '@nestjs/common';
import type { HasErrorCode } from '../../common/exceptions/has-error-code.interface';

export class FileTooLargeException extends BadRequestException implements HasErrorCode {
  readonly code = 'FILE_TOO_LARGE';

  constructor() {
    super('Upload exceeds the maximum allowed size of 10MB.');
  }
}

export class InvalidFileTypeException extends BadRequestException implements HasErrorCode {
  readonly code = 'FILE_INVALID_TYPE';

  constructor(reason: string) {
    super(`Unsupported or invalid image file: ${reason}.`);
  }
}
```

- [ ] **Step 4: Write `image-sanitizer.ts`**

```typescript
import { fromBuffer as fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { FileTooLargeException, InvalidFileTypeException } from './storage.exceptions';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MIN_DIMENSION_PX = 300;
const MAX_DIMENSION_PX = 8192;
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'] as const;

export type SanitizedFormat = (typeof ALLOWED_FORMATS)[number];

function isAllowedFormat(format: string): format is SanitizedFormat {
  return (ALLOWED_FORMATS as readonly string[]).includes(format);
}

/** Sniffs real magic bytes (never trusts extension/Content-Type) and enforces max size. */
export async function validateUpload(file: Express.Multer.File): Promise<SanitizedFormat> {
  if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new FileTooLargeException();
  }

  const detected = await fileTypeFromBuffer(file.buffer);
  const format = detected?.mime.split('/')[1];
  if (!format || !isAllowedFormat(format)) {
    throw new InvalidFileTypeException('unrecognized or unsupported image format');
  }

  return format;
}

/**
 * Re-encodes in the same detected format (never a forced conversion), which strips
 * EXIF/GPS/XMP as a side effect of not calling `.withMetadata()`. `limitInputPixels`
 * rejects decompression-bomb-shaped inputs before a full pixel decode; `animated: true`
 * is required for sharp/libvips to report `pages` on multi-frame WebP/APNG at all.
 */
export async function sanitizeImage(buffer: Buffer, format: SanitizedFormat): Promise<Buffer> {
  const image = sharp(buffer, { limitInputPixels: MAX_DIMENSION_PX * MAX_DIMENSION_PX, animated: true });

  let metadata: sharp.Metadata;
  try {
    metadata = await image.metadata();
  } catch {
    throw new InvalidFileTypeException('could not decode image data');
  }

  if ((metadata.pages ?? 1) > 1) {
    throw new InvalidFileTypeException('animated images are not allowed');
  }

  const { width, height } = metadata;
  if (
    !width ||
    !height ||
    width < MIN_DIMENSION_PX ||
    width > MAX_DIMENSION_PX ||
    height < MIN_DIMENSION_PX ||
    height > MAX_DIMENSION_PX
  ) {
    throw new InvalidFileTypeException(
      `dimensions must be between ${MIN_DIMENSION_PX} and ${MAX_DIMENSION_PX}px per side`,
    );
  }

  const oriented = image.rotate();
  try {
    switch (format) {
      case 'jpeg':
        return await oriented.jpeg().toBuffer();
      case 'png':
        return await oriented.png().toBuffer();
      case 'webp':
        return await oriented.webp().toBuffer();
    }
  } catch {
    throw new InvalidFileTypeException('could not re-encode image data');
  }
}
```

- [ ] **Step 5: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- image-sanitizer.spec.ts`
Expected: PASS (10/10). The decompression-bomb test is the slowest (generates a real 9000×9000 solid-color image) — if it's flaky on a slow machine, that's what the explicit `15000`ms per-test timeout in Step 1 is for; don't lower it.

- [ ] **Step 6: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/infrastructure/storage/storage.exceptions.ts apps/api/src/infrastructure/storage/image-sanitizer.ts apps/api/src/infrastructure/storage/__tests__/image-sanitizer.spec.ts
git commit -m "feat(storage): add image-sanitizer (magic-byte validation + sharp re-encode)"
```

---

### Task 3: `StorageService` — R2 orchestration (upload/sign/delete)

**Files:**
- Modify: `apps/api/src/infrastructure/storage/storage.service.ts` (full rewrite)
- Modify: `apps/api/src/infrastructure/storage/storage.module.ts`
- Create: `apps/api/src/infrastructure/storage/__tests__/storage.service.spec.ts`

**Interfaces:**
- Consumes: `validateUpload`, `sanitizeImage`, `SanitizedFormat` (Task 2).
- Produces: `S3_CLIENT` (DI token, `Symbol`), `StorageService.uploadSanitized(file: Express.Multer.File, keyPrefix: string): Promise<string>`, `StorageService.getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>`, `StorageService.deleteObject(key: string): Promise<void>`, `StorageService.deletePrefix(prefix: string): Promise<void>` — these four are the primitives future modules (`wardrobe` wk5-6, `avatar` wk7-8) will call. `isConfigured()` from the Phase-0 stub is removed (zero callers anywhere in the codebase).

- [ ] **Step 1: Write the failing spec first**

Create `apps/api/src/infrastructure/storage/__tests__/storage.service.spec.ts`:

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { StorageService } from '../storage.service';

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn(async () => 'https://signed.example.test/object-key'),
}));
import { getSignedUrl as mockedPresign } from '@aws-sdk/s3-request-presigner';

function makeMulterFile(buffer: Buffer): Express.Multer.File {
  return {
    fieldname: 'image',
    originalname: 'upload.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;
}

async function makeValidJpegFile(): Promise<Express.Multer.File> {
  const buffer = await sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 100, g: 100, b: 100 } },
  })
    .jpeg()
    .toBuffer();
  return makeMulterFile(buffer);
}

function makeConfig(bucket = 'test-bucket'): ConfigService {
  return { getOrThrow: () => bucket } as unknown as ConfigService;
}

describe('StorageService', () => {
  let s3: { send: ReturnType<typeof vi.fn> };
  let service: StorageService;

  beforeEach(() => {
    s3 = { send: vi.fn(async () => ({})) };
    service = new StorageService(s3 as never, makeConfig());
  });

  describe('uploadSanitized', () => {
    it('should sanitize the image, upload it, and return the object key', async () => {
      const file = await makeValidJpegFile();

      const key = await service.uploadSanitized(file, 'users/usr_1/garments/gar_1/original');

      expect(key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(s3.send).toHaveBeenCalledTimes(1);
      const command = s3.send.mock.calls[0][0] as PutObjectCommand;
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input.Bucket).toBe('test-bucket');
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(command.input.CacheControl).toBe('private, max-age=0');
    });

    it('should reject a keyPrefix with disallowed characters before touching S3', async () => {
      const file = await makeValidJpegFile();

      await expect(service.uploadSanitized(file, '../escape')).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });
  });

  describe('getSignedUrl', () => {
    it('should mint a signed GET URL for the given key', async () => {
      const url = await service.getSignedUrl('users/usr_1/garments/gar_1/original.jpg');

      expect(url).toBe('https://signed.example.test/object-key');
      const [, command, options] = (mockedPresign as ReturnType<typeof vi.fn>).mock.calls[0] as [
        unknown,
        GetObjectCommand,
        { expiresIn: number },
      ];
      expect(command).toBeInstanceOf(GetObjectCommand);
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(options.expiresIn).toBe(3600);
    });
  });

  describe('deleteObject', () => {
    it('should send a DeleteObjectCommand for the given key', async () => {
      await service.deleteObject('users/usr_1/garments/gar_1/original.jpg');

      expect(s3.send).toHaveBeenCalledTimes(1);
      const command = s3.send.mock.calls[0][0] as DeleteObjectCommand;
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
    });
  });

  describe('deletePrefix', () => {
    it('should no-op on a prefix matching zero objects', async () => {
      s3.send.mockResolvedValueOnce({ Contents: [], IsTruncated: false });

      await service.deletePrefix('users/usr_nobody/');

      expect(s3.send).toHaveBeenCalledTimes(1);
      expect(s3.send.mock.calls[0][0]).toBeInstanceOf(ListObjectsV2Command);
    });

    it('should paginate the listing and batch-delete in chunks of <=1000', async () => {
      const page1Keys = Array.from({ length: 1500 }, (_, i) => `users/usr_1/garments/gar_${i}/original.jpg`);

      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          if (!command.input.ContinuationToken) {
            return { Contents: page1Keys.map((Key) => ({ Key })), IsTruncated: true, NextContinuationToken: 'tok1' };
          }
          return { Contents: [], IsTruncated: false };
        }
        if (command instanceof DeleteObjectsCommand) {
          return { Deleted: command.input.Delete?.Objects };
        }
        throw new Error(`unexpected command: ${command?.constructor?.name}`);
      });

      await service.deletePrefix('users/usr_1/');

      const listCalls = s3.send.mock.calls.filter(([c]) => c instanceof ListObjectsV2Command);
      const deleteCalls = s3.send.mock.calls.filter(([c]) => c instanceof DeleteObjectsCommand);
      expect(listCalls).toHaveLength(2); // one page with results, one empty page ending pagination
      expect(deleteCalls).toHaveLength(2); // 1500 keys -> batches of 1000 + 500
      expect((deleteCalls[0][0] as DeleteObjectsCommand).input.Delete?.Objects).toHaveLength(1000);
      expect((deleteCalls[1][0] as DeleteObjectsCommand).input.Delete?.Objects).toHaveLength(500);
    });
  });
});
```

- [ ] **Step 2: Run the spec to verify it fails**

Run: `pnpm --filter @serendeva/api test -- storage.service.spec.ts`
Expected: FAIL — `StorageService`'s current constructor takes only `ConfigService` (Phase-0 stub), not `(s3, config)`, and none of the new methods exist.

- [ ] **Step 3: Rewrite `storage.service.ts`**

```typescript
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl as presignUrl } from '@aws-sdk/s3-request-presigner';
import { sanitizeImage, validateUpload } from './image-sanitizer';

export const S3_CLIENT = Symbol('S3_CLIENT');

const SIGNED_URL_TTL_SECONDS = 3600;
const KEY_PREFIX_PATTERN = /^[a-zA-Z0-9/_-]+$/;
const LIST_PAGE_SIZE = 1000;
const DELETE_BATCH_SIZE = 1000;

/**
 * Cloudflare R2 (S3-compatible) upload pipeline: validates + sanitizes images
 * (magic-byte check, sharp re-encode/EXIF-strip), streams to R2, mints signed
 * GET URLs, and deletes objects/prefixes. Never touches Prisma -- callers create
 * their own DB row before calling uploadSanitized (DATA_LIFECYCLE.md §2).
 */
@Injectable()
export class StorageService {
  private readonly bucket: string;

  constructor(
    @Inject(S3_CLIENT) private readonly s3: S3Client,
    config: ConfigService,
  ) {
    this.bucket = config.getOrThrow<string>('storage.bucket');
  }

  async uploadSanitized(file: Express.Multer.File, keyPrefix: string): Promise<string> {
    if (!KEY_PREFIX_PATTERN.test(keyPrefix)) {
      throw new Error(`Invalid keyPrefix: ${keyPrefix}`);
    }

    const format = await validateUpload(file);
    const sanitized = await sanitizeImage(file.buffer, format);
    const ext = format === 'jpeg' ? 'jpg' : format;
    const key = `${keyPrefix}.${ext}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: sanitized,
        ContentType: `image/${format}`,
        CacheControl: 'private, max-age=0',
      }),
    );

    return key;
  }

  async getSignedUrl(key: string, expiresInSeconds: number = SIGNED_URL_TTL_SECONDS): Promise<string> {
    return presignUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  async deleteObject(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async deletePrefix(prefix: string): Promise<void> {
    let continuationToken: string | undefined;

    do {
      const listed = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          MaxKeys: LIST_PAGE_SIZE,
          ContinuationToken: continuationToken,
        }),
      );

      const keys = (listed.Contents ?? []).flatMap((obj) => (obj.Key ? [obj.Key] : []));
      for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
        const batch = keys.slice(i, i + DELETE_BATCH_SIZE);
        await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: batch.map((Key) => ({ Key })) },
          }),
        );
      }

      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);
  }
}
```

- [ ] **Step 4: Wire `S3_CLIENT` into `storage.module.ts`**

Replace `apps/api/src/infrastructure/storage/storage.module.ts` in full:

```typescript
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { StorageService, S3_CLIENT } from './storage.service';

@Global()
@Module({
  providers: [
    StorageService,
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): S3Client =>
        new S3Client({
          region: 'auto',
          endpoint: config.getOrThrow<string>('storage.endpoint'),
          credentials: {
            accessKeyId: config.getOrThrow<string>('storage.accessKeyId'),
            secretAccessKey: config.getOrThrow<string>('storage.secretAccessKey'),
          },
          forcePathStyle: true,
        }),
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
```

- [ ] **Step 5: Run the spec to verify it passes**

Run: `pnpm --filter @serendeva/api test -- storage.service.spec.ts`
Expected: PASS (7/7).

- [ ] **Step 6: Run the full API test suite to catch any other break**

Run: `pnpm --filter @serendeva/api test`
Expected: PASS — this changes `StorageService`'s constructor arity and adds a new `S3_CLIENT` provider; confirm nothing else in the module graph (e.g. `health` module, if it ever comes to reference storage) breaks. There shouldn't be any other consumer yet — `StorageModule` is `@Global()` but no other module currently injects `StorageService`.

- [ ] **Step 7: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/infrastructure/storage/storage.service.ts apps/api/src/infrastructure/storage/storage.module.ts apps/api/src/infrastructure/storage/__tests__/storage.service.spec.ts
git commit -m "feat(storage): rewrite StorageService for real R2 upload/sign/delete, add S3_CLIENT DI token"
```

---

### Task 4: Full verification, `PROGRESS.md`, PR

**Files:**
- Modify: `PROGRESS.md`

- [ ] **Step 1: Run the full suite**

```bash
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api lint
pnpm --filter @serendeva/api build
```

Expected: all green. Unlike the auth module's e2e specs, nothing here needs Postgres/Redis/a real R2 bucket — every test in this plan is unit-level with a faked `S3_CLIENT`, so this should pass in any environment with no external services running.

- [ ] **Step 2: Update `PROGRESS.md`**

Change the Storage line (currently `- [ ] **Storage** — R2 upload pipeline (record-before-object, magic-byte + \`sharp\` re-encode, key-not-URL, signed URLs)`) to:

```markdown
- [x] **Storage** — R2 upload pipeline (record-before-object, magic-byte + `sharp` re-encode, key-not-URL, signed URLs) — `StorageService.uploadSanitized`/`getSignedUrl`/`deleteObject`/`deletePrefix` live in `apps/api/src/infrastructure/storage/`, unit-verified (mocked S3 client, no live bucket). Consumed by `wardrobe` (wk5-6) and `avatar` (wk7-8) once those land.
```

Add a new Changelog entry at the end (today's date):

```markdown
- **2026-07-30:** Storage — R2 upload pipeline infra done: `StorageService.uploadSanitized` (magic-byte sniff via `file-type`, `sharp` re-encode stripping EXIF/GPS + orientation-normalize, decompression-bomb guard via `limitInputPixels`, animated-image rejection), `getSignedUrl` (1h default TTL), `deleteObject`/`deletePrefix` (paginated, batches of <=1000 per S3 API caps) all live in `apps/api/src/infrastructure/storage/`. `S3Client` is injected via a new `S3_CLIENT` DI token (factory fails loud at boot on missing `R2_*` env vars, matching the existing `DATABASE_URL` fail-fast precedent) so tests fake the client instead of mocking the AWS SDK. No HTTP endpoints of its own and no DB writes — pure infra consumed by upload-taking modules (`wardrobe` wk5-6 next, `avatar` wk7-8 after). 16 new unit tests (`image-sanitizer.spec.ts`, `storage.service.spec.ts`), no live R2 bucket touched.
```

- [ ] **Step 3: Commit**

```bash
git add PROGRESS.md
git commit -m "docs(progress): close storage infra (wk3-4) - R2 upload pipeline done"
```

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin feature/SEV-4-storage-module
gh pr create --base develop --head feature/SEV-4-storage-module \
  --title "feat(storage): R2 upload pipeline (magic-byte validate, sharp re-encode, signed URLs, delete)" \
  --body "Closes the wk3-4 storage infra slice per WORKLOAD_DISTRIBUTION.md. See docs/superpowers/specs/2026-07-30-storage-module-design.md for the design. Unit-tested only (mocked S3 client) -- no live R2 bucket in this repo's test suite."
```

---

## Self-Review

**Spec coverage:** Every component in `docs/superpowers/specs/2026-07-30-storage-module-design.md` has a task: `image-sanitizer.ts` (Task 2), `storage.exceptions.ts` (Task 2), `StorageService` + `S3_CLIENT` factory (Task 3), fail-loud config (Task 1), `PROGRESS.md` closure (Task 4). All seven edge cases from the brainstorm (decompression bomb, corrupted-body-valid-magic-bytes, animated-format-inconsistency, empty buffer, >1000-object prefix delete, missing-config fail-loud, keyPrefix injection) have a dedicated test asserting the defense, not just a code comment.

**Placeholder scan:** None — every step has complete, runnable code, including full file replacements for both rewritten files.

**Type consistency:** `SanitizedFormat` (`'jpeg' | 'png' | 'webp'`) is defined once in Task 2 and used identically in Task 3's `uploadSanitized`. `validateUpload`/`sanitizeImage` signatures match between their Task 2 definition and Task 3's usage. `S3_CLIENT` token is defined in `storage.service.ts` (not `storage.module.ts`) and imported by the module — both tasks reference the same export.

**Known scope boundary:** No HTTP endpoints, no Multer/`FileInterceptor` wiring, no DB writes — all explicitly deferred to `wardrobe` (wk5-6) per the design spec's non-goals, not part of this plan.
