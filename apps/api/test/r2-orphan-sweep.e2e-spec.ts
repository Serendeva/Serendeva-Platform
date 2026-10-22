import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { AssetsSweepOrphansHandler } from '../src/modules/platform/handlers/assets-sweep-orphans.handler';

const DOMAIN = '@e2e-r2orphans.test';
const HOUR = 3_600_000;

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 is an in-memory bucket;
// every ownership query runs against the real database, and the walk is scoped to this file's own
// accounts (`users/{id}/`) so it never touches another suite's data.
describe('assets:sweep-orphans, R2 objects (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let handler: AssetsSweepOrphansHandler;
  const bucket = new Map<string, Date>();
  let seq = 0;

  beforeAll(async () => {
    // The sweep only deletes when told to; the default is a dry run.
    process.env.ORPHAN_SWEEP_MODE = 'delete';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useValue(new S3Client({ region: 'auto', endpoint: 'http://localhost:1' }))
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = moduleRef.get(PrismaService);
    handler = moduleRef.get(AssetsSweepOrphansHandler);
    const storage = moduleRef.get(StorageService);
    vi.spyOn(storage, 'listObjects').mockImplementation(async function* (prefix: string) {
      const page = [...bucket]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, lastModified]) => ({ key, lastModified }));
      yield page;
    });
    vi.spyOn(storage, 'deleteObjects').mockImplementation(async (keys: readonly string[]) => {
      for (const key of keys) bucket.delete(key);
      return keys.length;
    });
  });

  afterEach(async () => {
    bucket.clear();
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  afterAll(async () => {
    delete process.env.ORPHAN_SWEEP_MODE;
    await app?.close();
  });

  const makeUser = (): Promise<{ id: string }> =>
    prisma.user.create({
      data: { email: `r2o${Date.now()}-${++seq}${DOMAIN}`, firstName: 'R', lastName: 'O' },
      select: { id: true },
    });
  const put = (key: string, ageHours = 25): void => {
    bucket.set(key, new Date(Date.now() - ageHours * HOUR));
  };
  const keys = (): string[] => [...bucket.keys()].sort();

  it('keeps what rows point at and deletes superseded, unlisted and ownerless files', async () => {
    const user = await makeUser();
    const u = `users/${user.id}`;
    const garment = await prisma.garment.create({
      data: {
        userId: user.id,
        status: 'READY',
        originalImageKey: '',
        processedImageKey: '',
        thumbnailKey: '',
      },
    });
    await prisma.garment.update({
      where: { id: garment.id },
      data: {
        originalImageKey: `${u}/garments/${garment.id}/original.jpg`,
        processedImageKey: `${u}/garments/${garment.id}/processed.png`,
        thumbnailKey: `${u}/garments/${garment.id}/thumb.webp`,
      },
    });
    await prisma.garment3DAsset.create({
      data: { garmentId: garment.id, meshKey: `${u}/garments/${garment.id}/model.glb` },
    });
    const outfit = await prisma.outfit.create({
      data: { userId: user.id, previewKey: `${u}/outfits/OUTFIT/preview.webp` },
    });
    await prisma.outfit.update({
      where: { id: outfit.id },
      data: { previewKey: `${u}/outfits/${outfit.id}/preview.webp` },
    });
    const avatar = await prisma.avatar.create({
      data: { userId: user.id, status: 'READY', meshKey: `${u}/avatar/AV/model.glb` },
    });
    await prisma.avatar.update({
      where: { id: avatar.id },
      data: { meshKey: `${u}/avatar/${avatar.id}/model.glb` },
    });
    await prisma.tryOnRender.create({
      data: {
        userId: user.id,
        avatarId: avatar.id,
        outfitId: outfit.id,
        output: 'PREVIEW',
        pose: 'FRONT_STANDING',
        contentHash: 'h',
        previewKey: `${u}/outfits/${outfit.id}/try-on/current/preview.webp`,
        jobId: 'current',
      },
    });

    const owned = [
      `${u}/garments/${garment.id}/original.jpg`,
      `${u}/garments/${garment.id}/processed.png`,
      `${u}/garments/${garment.id}/thumb.webp`,
      `${u}/garments/${garment.id}/model.glb`,
      `${u}/outfits/${outfit.id}/preview.webp`,
      `${u}/avatar/${avatar.id}/model.glb`,
      `${u}/outfits/${outfit.id}/try-on/current/preview.webp`,
    ];
    const orphans = [
      `${u}/garments/${garment.id}/old-processed.png`,
      `${u}/garments/deleted-garment/original.jpg`,
      `${u}/outfits/${outfit.id}/try-on/superseded/preview.webp`,
      `${u}/outfits/deleted-outfit/try-on/x/preview.webp`,
      `${u}/avatar/${avatar.id}/model-v1.glb`,
    ];
    for (const key of [...owned, ...orphans]) put(key);
    put(`${u}/garments/${garment.id}/fresh-leftover.png`, 2); // too young to judge
    put(`${u}/misc/unknown/shape.bin`); // not a key shape the sweep knows

    const result = await handler.sweepOrphanObjects(new Date(), { userIds: [user.id] });

    expect(result).toEqual({ orphanObjectsDeleted: orphans.length, failed: 0 });
    expect(keys()).toEqual(
      [
        ...owned,
        `${u}/garments/${garment.id}/fresh-leftover.png`,
        `${u}/misc/unknown/shape.bin`,
      ].sort(),
    );
  });

  it('leaves the whole folder of a garment still being uploaded or processed, and of a running try-on', async () => {
    const user = await makeUser();
    const u = `users/${user.id}`;
    const uploading = await prisma.garment.create({
      data: { userId: user.id, status: 'UPLOADING', originalImageKey: '' },
    });
    const processing = await prisma.garment.create({
      data: { userId: user.id, status: 'PROCESSING', originalImageKey: '' },
    });
    const avatar = await prisma.avatar.create({ data: { userId: user.id, status: 'GENERATING' } });
    const outfit = await prisma.outfit.create({ data: { userId: user.id } });
    const job = await prisma.processingJob.create({
      data: {
        type: 'avatar:render-try-on',
        status: 'PROCESSING',
        contractVersion: '1.2.0',
        payload: {},
        userId: user.id,
      },
    });
    const inFlight = [
      `${u}/garments/${uploading.id}/original.jpg`,
      `${u}/garments/${processing.id}/processed.png`,
      `${u}/avatar/${avatar.id}/model.glb`,
      `${u}/outfits/${outfit.id}/try-on/${job.id}/preview.webp`,
    ];
    for (const key of inFlight) put(key);

    const result = await handler.sweepOrphanObjects(new Date(), { userIds: [user.id] });

    expect(result.orphanObjectsDeleted).toBe(0);
    expect(keys()).toEqual([...inFlight].sort());
    await prisma.processingJob.delete({ where: { id: job.id } });
  });

  it("does not let one user's row protect a file carrying another user's id", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const garment = await prisma.garment.create({
      data: { userId: owner.id, status: 'PROCESSING', originalImageKey: '' },
    });
    const stray = `users/${other.id}/garments/${garment.id}/original.jpg`;
    put(stray);

    await handler.sweepOrphanObjects(new Date(), { userIds: [owner.id, other.id] });

    expect(keys()).toEqual([]);
  });
});
