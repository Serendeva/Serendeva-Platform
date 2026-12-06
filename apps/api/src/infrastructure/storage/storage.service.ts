import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { S3Client } from '@aws-sdk/client-s3';
import { ObjectBucket } from './object-bucket';

export { ObjectBucket, type StoredObject } from './object-bucket';

export const S3_CLIENT = Symbol('S3_CLIENT');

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

/** The assets bucket: everything a client can be shown (`users/`, `vendors/`, `tmp/exports/`). */
@Injectable()
export class StorageService extends ObjectBucket {
  /** Tells the two buckets apart for the compiler: a worker bucket is not an assets bucket. */
  readonly role = 'assets' as const;

  constructor(@Inject(S3_CLIENT) s3: S3Client, config: ConfigService) {
    super(s3, requireConfig(config, 'storage.bucket'));
  }
}
