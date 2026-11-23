import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import {
  avatarRenderTryOnDataSchema,
  CONTRACT_VERSION,
  JOB_TYPES,
  jobEnvelopeSchema,
  QUEUE_NAMES,
} from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { QueueService } from '../../../../infrastructure/queue/queue.service';
import type { StorageService } from '../../../../infrastructure/storage/storage.service';
import { TryOnService } from '../try-on.service';

interface CapturedAdd {
  readonly queueName: string;
  readonly jobName: string;
  readonly data: unknown;
  readonly options: { readonly jobId?: string } | undefined;
}

const capturedAdds: CapturedAdd[] = [];
const FIXTURE_TIMESTAMP = '2026-01-01T00:00:00.000Z';
const FIXTURE_PATH = resolve(
  process.cwd(),
  '../../packages/types/fixtures/jobs/avatar-render-try-on.json',
);
const JOB_ID = 'fixture-job-avatar-render-try-on';
const TRACE_ID = 'fixture-trace-avatar-render-try-on';
const USER_ID = 'fixture-user-avatar-render-try-on';
const AVATAR_ID = 'fixture-avatar-render-try-on';
const OUTFIT_ID = 'fixture-outfit-render-try-on';
const GARMENT_ID = 'fixture-garment-render-try-on';
const AVATAR_MESH_KEY = `users/${USER_ID}/avatar/${AVATAR_ID}/model.glb`;
const PROCESSED_IMAGE_KEY = `users/${USER_ID}/garments/${GARMENT_ID}/processed.webp`;
const PROCESSED_AT = new Date('2026-10-01T10:00:00.000Z');
const REQUEST = { outfitId: OUTFIT_ID, output: 'BOTH', pose: 'FRONT_STANDING' } as const;

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation((name: string) => ({
    add: vi.fn(async (jobName: string, data: unknown, options?: { readonly jobId?: string }) => {
      capturedAdds.push({ queueName: name, jobName, data, options });
    }),
    close: vi.fn(async () => undefined),
  })),
}));

function makeProducerDependencies() {
  const prisma = {
    avatar: {
      findUnique: vi.fn(async () => ({
        id: AVATAR_ID,
        status: 'READY',
        meshKey: AVATAR_MESH_KEY,
        processedAt: PROCESSED_AT,
      })),
    },
    outfit: {
      findFirst: vi.fn(async () => ({
        id: OUTFIT_ID,
        items: [
          {
            id: 'fixture-outfit-item-render-try-on',
            category: 'TOP',
            garmentId: GARMENT_ID,
            catalogItemId: null,
            garment: {
              userId: USER_ID,
              status: 'READY',
              processedImageKey: PROCESSED_IMAGE_KEY,
              processedAt: PROCESSED_AT,
              asset3D: null,
            },
            catalogItem: null,
          },
        ],
      })),
    },
    tryOnRender: {
      findUnique: vi.fn(async () => null),
    },
    processingJob: {
      updateManyAndReturn: vi.fn(async () => []),
      updateMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({ id: JOB_ID })),
    },
  };
  Object.assign(prisma, {
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(prisma)),
  });
  const storage = { getSignedUrl: vi.fn(async (key: string) => `https://example.invalid/${key}`) };
  const events = { emit: vi.fn() };
  return { prisma, storage, events };
}

describe('avatar:render-try-on fixture capture', () => {
  beforeEach(() => {
    capturedAdds.length = 0;
  });

  it('captures the real producer envelope at BullMQ Queue.add()', async () => {
    const dependencies = makeProducerDependencies();
    const config = {
      get: (key: string): string | undefined =>
        key === 'redis.url' ? 'redis://127.0.0.1:6379' : undefined,
    } as ConfigService;
    const queueService = new QueueService(config);
    const tryOnService = new TryOnService(
      dependencies.prisma as unknown as PrismaService,
      dependencies.storage as unknown as StorageService,
      queueService,
      dependencies.events as unknown as EventEmitter2,
    );

    try {
      const captureStartedAt = Date.now();
      const result = await tryOnService.request(USER_ID, REQUEST, TRACE_ID);
      const captureFinishedAt = Date.now();

      expect(result).toEqual({
        kind: 'queued',
        body: { jobId: JOB_ID, status: 'QUEUED', estimatedSeconds: expect.any(Number) },
      });
      expect(dependencies.storage.getSignedUrl).not.toHaveBeenCalled();
      expect(capturedAdds).toHaveLength(1);
      const captured = capturedAdds[0];
      if (!captured) throw new Error('Queue.add() did not capture a try-on job');
      expect(captured.queueName).toBe(QUEUE_NAMES.AVATAR);
      expect(captured.jobName).toBe(JOB_TYPES.AVATAR_RENDER_TRY_ON);

      const envelope = jobEnvelopeSchema.parse(captured.data);
      expect(captured.data).toEqual(envelope);
      expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
      expect(envelope.jobId).toBe(JOB_ID);
      expect(envelope.traceId).toBe(TRACE_ID);
      expect(envelope.userId).toBe(USER_ID);
      const enqueuedAt = Date.parse(envelope.enqueuedAt);
      expect(enqueuedAt).toBeGreaterThanOrEqual(captureStartedAt);
      expect(enqueuedAt).toBeLessThanOrEqual(captureFinishedAt);

      const data = avatarRenderTryOnDataSchema.parse(envelope.data);
      expect(data).toEqual({
        avatarId: AVATAR_ID,
        avatarMeshKey: AVATAR_MESH_KEY,
        outfitId: OUTFIT_ID,
        items: [
          {
            outfitItemId: 'fixture-outfit-item-render-try-on',
            garmentId: GARMENT_ID,
            catalogItemId: null,
            category: 'TOP',
            processedImageKey: PROCESSED_IMAGE_KEY,
            meshKey: null,
            textureKey: null,
          },
        ],
        options: { output: 'BOTH', pose: 'FRONT_STANDING' },
      });
      expect(captured.options?.jobId).toBe(envelope.jobId);

      const normalizedEnvelope = { ...envelope, enqueuedAt: FIXTURE_TIMESTAMP };
      const serializedEnvelope = JSON.stringify(normalizedEnvelope, null, 2);
      if (serializedEnvelope === undefined) {
        throw new Error('Queue.add() envelope could not be serialized as JSON');
      }

      await mkdir(dirname(FIXTURE_PATH), { recursive: true });
      const overwrite = process.env.BL096_OVERWRITE_AVATAR_RENDER_TRY_ON_FIXTURE === '1';
      try {
        await writeFile(FIXTURE_PATH, `${serializedEnvelope}\n`, {
          encoding: 'utf8',
          flag: overwrite ? 'w' : 'wx',
        });
      } catch (error) {
        if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(
            'Fixture already exists. To deliberately replace it, run ' +
              '`pnpm --filter @serendeva/api capture:avatar-render-try-on-fixture:overwrite`.',
          );
        }
        throw error;
      }
    } finally {
      await queueService.onModuleDestroy();
    }
  });
});
