import { randomUUID } from 'node:crypto';
import { S3Client } from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../storage.service';

/**
 * Manual check against a REAL R2 bucket (BL-048). Skipped unless R2_REAL_TEST=1, so normal test runs never
 * touch the network. Use a staging bucket and a token scoped to it:
 *
 *   cd apps/api
 *   set -a; . ./.env; set +a      # R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
 *   R2_REAL_TEST=1 pnpm exec vitest run src/infrastructure/storage/__tests__/storage.r2-real.spec.ts
 *
 * Everything is written under one random `tmp/r2-real-check/<id>/` prefix and removed afterwards.
 */
const enabled = process.env.R2_REAL_TEST === '1';

function config(): ConfigService {
  const values: Record<string, string | undefined> = {
    'storage.bucket': process.env.R2_BUCKET_NAME,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe.skipIf(!enabled)('StorageService against real R2', () => {
  const prefix = `tmp/r2-real-check/${randomUUID()}`;
  let storage: StorageService;

  beforeAll(() => {
    const s3 = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
      },
      forcePathStyle: true,
    });
    storage = new StorageService(s3, config());
  });

  afterAll(async () => {
    if (storage) await storage.deletePrefix(`${prefix}/`);
  });

  async function upload(name: string): Promise<{ key: string; marker: string }> {
    const marker = `exif-marker-${randomUUID()}`;
    const buffer = await sharp({
      create: { width: 400, height: 400, channels: 3, background: '#336699' },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: marker } } })
      .jpeg()
      .toBuffer();
    expect(buffer.includes(Buffer.from(marker))).toBe(true); // the input really carries the marker
    const key = await storage.uploadSanitized(
      {
        buffer,
        size: buffer.length,
        mimetype: 'image/jpeg',
        originalname: 'x.jpg',
      } as Express.Multer.File,
      `${prefix}/${name}`,
    );
    return { key, marker };
  }

  it('uploads a sanitised image that a signed URL serves without its metadata', async () => {
    const { key, marker } = await upload('garment');
    expect(key).toBe(`${prefix}/garment.jpg`);

    const response = await fetch(await storage.getSignedUrl(key));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.includes(Buffer.from(marker))).toBe(false); // EXIF stripped by the re-encode
    expect((await sharp(body).metadata()).exif).toBeUndefined();
  });

  it('refuses the same object without a signature', async () => {
    const { key } = await upload('private');
    const signed = new URL(await storage.getSignedUrl(key));
    const unsigned = `${signed.origin}${signed.pathname}`;
    expect((await fetch(unsigned)).status).toBeGreaterThanOrEqual(400);
  });

  it('writes JSON, lists it with a modification time, and deletes by age', async () => {
    const key = `${prefix}/data.json`;
    await storage.putJson(key, JSON.stringify({ ok: true }));

    const listed = [];
    for await (const page of storage.listObjects(`${prefix}/`)) listed.push(...page);
    const entry = listed.find((o) => o.key === key);
    expect(entry?.lastModified).toBeInstanceOf(Date);

    const past = new Date(Date.now() - 24 * 3600_000);
    expect(await storage.deleteOlderThan(`${prefix}/`, past)).toBe(0); // nothing is a day old
    expect(
      await storage.deleteOlderThan(`${prefix}/`, new Date(Date.now() + 60_000)),
    ).toBeGreaterThan(0);
  });

  it('removes a deleted object (signed URL then answers not found)', async () => {
    const { key } = await upload('gone');
    await storage.deleteObject(key);
    expect((await fetch(await storage.getSignedUrl(key))).status).toBe(404);
  });

  it('refuses a blank prefix before touching the bucket', async () => {
    await expect(storage.deletePrefix('')).rejects.toThrow();
    await expect(storage.deletePrefix('   ')).rejects.toThrow();
  });
});
