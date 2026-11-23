import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { CONTRACT_VERSION, garmentProcessDataSchema, jobEnvelopeSchema } from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { WardrobeService } from '../wardrobe.service';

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
  '../../packages/types/fixtures/jobs/garment-process.json',
);
const JOB_ID = 'fixture-job-garment-process';
const TRACE_ID = 'fixture-trace-garment-process';
const USER_ID = 'fixture-user-1';
const GARMENT_ID = 'fixture-garment-1';

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation((name: string) => ({
    add: vi.fn(async (jobName: string, data: unknown, options?: { readonly jobId?: string }) => {
      capturedAdds.push({ queueName: name, jobName, data, options });
    }),
    close: vi.fn(async () => undefined),
  })),
}));

function makeFile(): Express.Multer.File {
  return {
    buffer: Buffer.from('synthetic-garment-image'),
    originalname: 'synthetic-shirt.jpg',
  } as Express.Multer.File;
}

function makeProducerDependencies() {
  let garmentSequence = 0;
  const garmentRows = new Map<string, Record<string, unknown>>();
  const prisma = {
    garment: {
      count: vi.fn(async () => garmentRows.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `fixture-garment-${++garmentSequence}`;
        const row = { id, status: 'UPLOADING', ...data };
        garmentRows.set(id, row);
        return row;
      }),
      update: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = garmentRows.get(id);
          if (!row) throw new Error(`Missing synthetic garment ${id}`);
          Object.assign(row, data);
          return row;
        },
      ),
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      deleteMany: vi.fn(async () => ({ count: 0 })),
      delete: vi.fn(async () => undefined),
      groupBy: vi.fn(async () => []),
    },
    processingJob: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'fixture-job-garment-process',
        ...data,
      })),
    },
  };
  const storage = {
    uploadSanitized: vi.fn(
      async (_file: Express.Multer.File, keyPrefix: string) => `${keyPrefix}.jpg`,
    ),
    deletePrefix: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async (key: string) => `https://example.invalid/${key}`),
  };
  return { prisma, storage };
}

describe('garment:process fixture capture', () => {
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
    const wardrobeService = new WardrobeService(
      dependencies.prisma as never,
      dependencies.storage as never,
      queueService,
    );

    try {
      const captureStartedAt = Date.now();
      await wardrobeService.createGarment(USER_ID, {}, makeFile(), TRACE_ID);
      const captureFinishedAt = Date.now();

      expect(capturedAdds).toHaveLength(1);
      const captured = capturedAdds[0];
      if (!captured) throw new Error('Queue.add() did not capture a garment job');
      expect(captured.queueName).toBe('garment');
      expect(captured.jobName).toBe('garment:process');

      const envelope = jobEnvelopeSchema.parse(captured.data);
      expect(captured.data).toEqual(envelope);
      expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
      expect(envelope.jobId).toBe(JOB_ID);
      expect(envelope.traceId).toBe(TRACE_ID);
      expect(envelope.userId).toBe(USER_ID);
      const enqueuedAt = Date.parse(envelope.enqueuedAt);
      expect(enqueuedAt).toBeGreaterThanOrEqual(captureStartedAt);
      expect(enqueuedAt).toBeLessThanOrEqual(captureFinishedAt);
      const data = garmentProcessDataSchema.parse(envelope.data);
      expect(data).toEqual({
        garmentId: GARMENT_ID,
        originalImageKey: `users/${USER_ID}/garments/${GARMENT_ID}/original.jpg`,
        options: { generate3d: false },
      });
      expect(captured.options?.jobId).toBe(envelope.jobId);
      const normalizedEnvelope = { ...envelope, enqueuedAt: FIXTURE_TIMESTAMP };
      const serializedEnvelope = JSON.stringify(normalizedEnvelope, null, 2);
      if (serializedEnvelope === undefined) {
        throw new Error('Queue.add() envelope could not be serialized as JSON');
      }

      await mkdir(dirname(FIXTURE_PATH), { recursive: true });
      const overwrite = process.env.BL096_OVERWRITE_GARMENT_PROCESS_FIXTURE === '1';
      try {
        await writeFile(FIXTURE_PATH, `${serializedEnvelope}\n`, {
          encoding: 'utf8',
          flag: overwrite ? 'w' : 'wx',
        });
      } catch (error) {
        if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(
            'Fixture already exists. To deliberately replace it, run ' +
              '`pnpm --filter @serendeva/api capture:garment-process-fixture:overwrite`.',
          );
        }
        throw error;
      }
    } finally {
      await queueService.onModuleDestroy();
    }
  });
});
