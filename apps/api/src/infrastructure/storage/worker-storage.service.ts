import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { S3Client } from '@aws-sdk/client-s3';
import { ObjectBucket } from './object-bucket';
import { S3_CLIENT, requireConfig } from './storage.service';

/**
 * The AI worker's bucket: body photos in flight (`tmp/body-photos/`) and results waiting for the API to
 * promote them into the assets bucket. When `R2_WORKER_BUCKET_NAME` is unset this is the assets bucket
 * itself (one-bucket mode), so nothing changes until the owner creates the second bucket
 * (docs/decisions/worker-bucket.md).
 */
@Injectable()
export class WorkerStorageService extends ObjectBucket {
  /** Tells the two buckets apart for the compiler: a worker bucket is not an assets bucket. */
  readonly role = 'worker' as const;

  constructor(@Inject(S3_CLIENT) s3: S3Client, config: ConfigService) {
    super(s3, requireConfig(config, 'storage.workerBucket'));
  }
}
