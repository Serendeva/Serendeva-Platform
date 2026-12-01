/**
 * The worker-bucket split against a REAL S3 server with real per-bucket policies (BL-140,
 * docs/decisions/worker-bucket.md). Skipped unless the local rig is up and RIG_S3_TEST=1:
 *
 *   pnpm rig:up   # starts the S3 server and creates the two buckets and three users
 *   pnpm rig:test-storage
 *
 * It proves what the unit tests cannot: that a copy between two buckets works, that the ownership check
 * keeps a foreign key out of the assets bucket, and that each credential can do exactly what the design
 * says and nothing more. Every object lives under one random `users/rig-test-<id>/` folder and is deleted
 * afterwards. Not run in CI (no S3 server there). Real Cloudflare R2 is not covered.
 */
import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ResultAssetsService } from '../../queue/result-assets.service';
import { StorageService } from '../storage.service';
import { WorkerStorageService } from '../worker-storage.service';

const enabled = process.env.RIG_S3_TEST === '1';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run this through \`pnpm rig:test-storage\``);
  return value;
}

function clientFor(accessKeyId: string, secretAccessKey: string): S3Client {
  return new S3Client({
    region: 'us-east-1',
    endpoint: env('RIG_S3_ENDPOINT'),
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId, secretAccessKey },
  });
}

async function isDenied(run: Promise<unknown>): Promise<boolean> {
  try {
    await run;
    return false;
  } catch (err) {
    return err instanceof Error && ['AccessDenied', 'Forbidden'].includes(err.name);
  }
}

async function readText(client: S3Client, bucket: string, key: string): Promise<string> {
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return (await response.Body?.transformToString()) ?? '';
}

async function exists(client: S3Client, bucket: string, key: string): Promise<boolean> {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (err) {
    if (err instanceof Error && err.name === 'NotFound') return false;
    throw err;
  }
}

describe.skipIf(!enabled)('worker bucket on a real S3 server', () => {
  const run = randomUUID().slice(0, 8);
  const folder = `users/rig-test-${run}/garments/gar_1/`;
  const strangers = `users/rig-test-${run}-other/garments/gar_9/`;
  let assetsBucket = '';
  let workerBucket = '';
  let apiClient: S3Client;
  let workerWrite: S3Client;
  let workerRead: S3Client;
  let assets: StorageService;
  let worker: WorkerStorageService;
  let results: ResultAssetsService;
  const written: Array<{ bucket: string; key: string }> = [];

  const put = async (
    client: S3Client,
    bucket: string,
    key: string,
    body: string,
  ): Promise<void> => {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }));
    written.push({ bucket, key });
  };

  beforeAll(() => {
    assetsBucket = env('S3_ASSETS_BUCKET');
    workerBucket = env('S3_WORKER_BUCKET');
    apiClient = clientFor(env('S3_API_ACCESS_KEY'), env('S3_API_SECRET_KEY'));
    workerWrite = clientFor(env('S3_WORKER_WRITE_ACCESS_KEY'), env('S3_WORKER_WRITE_SECRET_KEY'));
    workerRead = clientFor(env('S3_WORKER_READ_ACCESS_KEY'), env('S3_WORKER_READ_SECRET_KEY'));
    const config = {
      get: (key: string) =>
        ({ 'storage.bucket': assetsBucket, 'storage.workerBucket': workerBucket })[key],
    } as unknown as ConfigService;
    assets = new StorageService(apiClient, config);
    worker = new WorkerStorageService(apiClient, config);
    results = new ResultAssetsService(assets, worker);
  });

  afterAll(async () => {
    for (const { bucket, key } of written) {
      await apiClient
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
        .catch(() => undefined);
    }
  });

  describe('credentials', () => {
    it('lets the worker write only its own bucket', async () => {
      await put(workerWrite, workerBucket, `${folder}processed.png`, 'cutout');

      expect(await readText(workerWrite, workerBucket, `${folder}processed.png`)).toBe('cutout');
      expect(
        await isDenied(
          workerWrite.send(
            new PutObjectCommand({ Bucket: assetsBucket, Key: `${folder}evil.png`, Body: 'x' }),
          ),
        ),
      ).toBe(true);
    });

    it('keeps the worker-write credential out of the assets bucket entirely', async () => {
      await put(apiClient, assetsBucket, `${folder}original.jpg`, 'photo');

      expect(
        await isDenied(
          workerWrite.send(
            new GetObjectCommand({ Bucket: assetsBucket, Key: `${folder}original.jpg` }),
          ),
        ),
      ).toBe(true);
    });

    it('lets the worker read the assets bucket but never write or delete there', async () => {
      await put(apiClient, assetsBucket, `${folder}original.jpg`, 'photo');

      expect(await readText(workerRead, assetsBucket, `${folder}original.jpg`)).toBe('photo');
      expect(
        await isDenied(
          workerRead.send(
            new PutObjectCommand({ Bucket: assetsBucket, Key: `${folder}evil.png`, Body: 'x' }),
          ),
        ),
      ).toBe(true);
      expect(
        await isDenied(
          workerRead.send(
            new DeleteObjectCommand({ Bucket: assetsBucket, Key: `${folder}original.jpg` }),
          ),
        ),
      ).toBe(true);
      expect(await exists(apiClient, assetsBucket, `${folder}original.jpg`)).toBe(true);
    });

    it('keeps the read-only credential out of the worker bucket', async () => {
      expect(
        await isDenied(
          workerRead.send(
            new PutObjectCommand({ Bucket: workerBucket, Key: `${folder}evil.png`, Body: 'x' }),
          ),
        ),
      ).toBe(true);
    });
  });

  describe('promoting a result', () => {
    it("copies the worker's files into the assets bucket and leaves the staged copies for release", async () => {
      await put(workerWrite, workerBucket, `${folder}processed.png`, 'cutout');
      await put(workerWrite, workerBucket, `${folder}thumb.webp`, 'thumb');

      const outcome = await results.promote({
        folder,
        keys: [`${folder}processed.png`, `${folder}thumb.webp`],
      });

      expect(outcome.status).toBe('promoted');
      expect(await readText(apiClient, assetsBucket, `${folder}processed.png`)).toBe('cutout');
      expect(await readText(apiClient, assetsBucket, `${folder}thumb.webp`)).toBe('thumb');
      written.push(
        { bucket: assetsBucket, key: `${folder}processed.png` },
        { bucket: assetsBucket, key: `${folder}thumb.webp` },
      );

      await results.release([`${folder}processed.png`, `${folder}thumb.webp`]);

      expect(await exists(apiClient, workerBucket, `${folder}processed.png`)).toBe(false);
      expect(await exists(apiClient, assetsBucket, `${folder}processed.png`)).toBe(true);
    });

    it("refuses a stranger's key and writes nothing into the assets bucket", async () => {
      await put(apiClient, assetsBucket, `${strangers}processed.png`, 'victim');
      await put(workerWrite, workerBucket, `${strangers}processed.png`, 'overwritten');

      const outcome = await results.promote({ folder, keys: [`${strangers}processed.png`] });

      expect(outcome).toEqual({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
      expect(await readText(apiClient, assetsBucket, `${strangers}processed.png`)).toBe('victim');
    });

    it('fails the result when a reported file was never staged', async () => {
      const outcome = await results.promote({ folder, keys: [`${folder}never-written.png`] });

      expect(outcome).toEqual({ status: 'refused', code: 'RESULT_ASSET_MISSING' });
    });
  });
});
