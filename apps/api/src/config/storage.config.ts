import { registerAs } from '@nestjs/config';

export const storageConfig = registerAs('storage', () => ({
  endpoint: process.env.R2_ENDPOINT,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET_NAME,
  // The AI worker's own bucket (docs/decisions/worker-bucket.md). Unset means one bucket: the worker's
  // bucket is the assets bucket, nothing is copied and nothing changes until the owner creates the second.
  workerBucket: process.env.R2_WORKER_BUCKET_NAME?.trim() || process.env.R2_BUCKET_NAME,
}));
