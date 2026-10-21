import { S3Client } from '@aws-sdk/client-s3';
import { Test } from '@nestjs/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

// Needs local Postgres only. Nothing listens on the Redis port below.
describe('API startup without Redis (e2e)', () => {
  const previous = { redis: process.env.REDIS_URL, worker: process.env.PLATFORM_WORKER_ENABLED };

  afterAll(() => {
    if (previous.redis === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previous.redis;
    if (previous.worker === undefined) delete process.env.PLATFORM_WORKER_ENABLED;
    else process.env.PLATFORM_WORKER_ENABLED = previous.worker;
  });

  it('finishes starting when Redis is unreachable, even with the platform worker on', async () => {
    process.env.REDIS_URL = 'redis://127.0.0.1:6399';
    process.env.PLATFORM_WORKER_ENABLED = 'true';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
      .compile();
    const app = moduleRef.createNestApplication();

    // A hang here means startup waits on Redis: the process stays up but never serves a request, so
    // the restart policy never gets a chance to help.
    await expect(app.init()).resolves.toBeDefined();
    // Not awaited: closing the existing queue and cache connections also waits for an unreachable
    // Redis (pre-existing, deferred), which is not what this test is about.
    void app.close().catch(() => undefined);
  }, 15_000);
});
