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
const JSON_KEY_PATTERN = /^[a-zA-Z0-9/_-]+\.json$/;
const LIST_PAGE_SIZE = 1000;
const DELETE_BATCH_SIZE = 1000;

/** One listed object: its key and when R2 says it was last written (if it says). */
export interface StoredObject {
  readonly key: string;
  readonly lastModified: Date | undefined;
}

function assertUsablePrefix(prefix: string): void {
  if (prefix.trim() === '') {
    // S3/R2 treats Prefix: '' as "match everything" -- an empty/blank prefix here
    // would silently enumerate and hard-delete the entire bucket.
    throw new Error('Invalid prefix: prefix must not be empty or whitespace-only');
  }
}

/**
 * `ConfigService.getOrThrow` only throws on `undefined` -- a blank/whitespace-only
 * string (e.g. `R2_ENDPOINT=` in a checked-in `.env`) sails through and only fails
 * later with a confusing SDK error on first use. This fails loud at boot instead.
 */
export function requireConfig(config: ConfigService, key: string): string {
  const value = config.get<string>(key);
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required configuration: ${key}`);
  }
  return value;
}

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
    this.bucket = requireConfig(config, 'storage.bucket');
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

  /**
   * Writes `json` (text the caller has already serialised and validated) as one private object.
   * A single PutObject is atomic -- the object is complete or not there at all -- so a failure
   * leaves no half-written file. Writing the same key again replaces it, which is what makes a
   * retried job idempotent.
   */
  async putJson(key: string, json: string): Promise<void> {
    if (!JSON_KEY_PATTERN.test(key) || key.includes('//')) {
      throw new Error('Invalid key: expected a plain `.json` object path');
    }
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: Buffer.from(json, 'utf8'),
        ContentType: 'application/json',
        CacheControl: 'private, max-age=0',
      }),
    );
  }

  async getSignedUrl(
    key: string,
    expiresInSeconds: number = SIGNED_URL_TTL_SECONDS,
  ): Promise<string> {
    return presignUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  async deleteObject(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async deletePrefix(prefix: string): Promise<void> {
    await this.deleteMatching(prefix, () => true);
  }

  /**
   * Deletes the objects under `prefix` that were last modified before `cutoff` and returns how many.
   * An object with no modification time is kept: its age is unknown, and deleting on a guess is the
   * one mistake that cannot be undone. Same blank-prefix guard and error reporting as `deletePrefix`.
   */
  async deleteOlderThan(prefix: string, cutoff: Date): Promise<number> {
    return this.deleteMatching(prefix, (object) => {
      return object.lastModified !== undefined && object.lastModified.getTime() < cutoff.getTime();
    });
  }

  /**
   * Walks every object under `prefix`, one listing page at a time, so callers never hold the whole
   * bucket in memory. `lastModified` is `undefined` when R2 does not report one.
   */
  async *listObjects(prefix: string): AsyncGenerator<StoredObject[], void, undefined> {
    assertUsablePrefix(prefix);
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
      yield (listed.Contents ?? []).flatMap((obj) =>
        obj.Key ? [{ key: obj.Key, lastModified: obj.LastModified }] : [],
      );
      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);
  }

  /**
   * Deletes exactly these keys, in batches, and returns how many. S3/R2 answers HTTP 200 even when
   * single keys fail, so the response's `Errors` are checked. The message carries codes only, never
   * the keys: under `tmp/body-photos/` a key says who took a body photo and when, and the message
   * ends up in logs (OPERATIONS_AND_RELIABILITY.md §3.2).
   */
  async deleteObjects(keys: readonly string[]): Promise<number> {
    for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
      const batch = keys.slice(i, i + DELETE_BATCH_SIZE);
      const result = await this.s3.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })) },
        }),
      );
      if (result.Errors && result.Errors.length > 0) {
        const codes = [...new Set(result.Errors.map((err) => err.Code ?? 'UnknownError'))].join(
          ', ',
        );
        throw new Error(`Failed to delete ${result.Errors.length} object(s): ${codes}`);
      }
    }
    return keys.length;
  }

  private async deleteMatching(
    prefix: string,
    shouldDelete: (object: StoredObject) => boolean,
  ): Promise<number> {
    let deleted = 0;
    for await (const page of this.listObjects(prefix)) {
      const keys = page.filter(shouldDelete).map((object) => object.key);
      deleted += await this.deleteObjects(keys);
    }
    return deleted;
  }
}
