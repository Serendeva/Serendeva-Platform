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
        const result = await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: batch.map((Key) => ({ Key })) },
          }),
        );

        if (result.Errors && result.Errors.length > 0) {
          const details = result.Errors.map((err) =>
            `${err.Key ?? '<unknown key>'}: ${err.Code ?? 'UnknownError'} ${err.Message ?? ''}`.trim(),
          ).join('; ');
          throw new Error(
            `Failed to delete ${result.Errors.length} object(s) under prefix "${prefix}": ${details}`,
          );
        }
      }

      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);
  }
}
