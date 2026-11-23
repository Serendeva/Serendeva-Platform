import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import {
  bodyMeasureDataSchema,
  CONTRACT_VERSION,
  JOB_TYPES,
  jobEnvelopeSchema,
  QUEUE_NAMES,
} from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import type { StorageService } from '../../../infrastructure/storage/storage.service';
import { BodyDetectService } from '../body-detect/body-detect.service';

interface CapturedAdd {
  readonly queueName: string;
  readonly jobName: string;
  readonly data: unknown;
  readonly options: { readonly jobId?: string } | undefined;
}

const capturedAdds: CapturedAdd[] = [];
const FIXTURE_TIMESTAMP = '2026-01-01T00:00:00.000Z';
const FIXTURE_PATH = resolve(process.cwd(), '../../packages/types/fixtures/jobs/body-measure.json');
const JOB_ID = 'fixture-job-body-measure';
const TRACE_ID = 'fixture-trace-body-measure';
const USER_ID = 'fixture-user-body-measure';
const DECLARED_HEIGHT_CM = 171.6;
const REFERENCE_OBJECT = 'A4_PAPER';
const FRONT_FILE = {
  originalname: 'synthetic-body-front.jpg',
  mimetype: 'image/jpeg',
  buffer: Buffer.from('synthetic front image bytes'),
} as Express.Multer.File;
const SIDE_FILE = {
  originalname: 'synthetic-body-side.jpg',
  mimetype: 'image/jpeg',
  buffer: Buffer.from('synthetic side image bytes'),
} as Express.Multer.File;
const PHOTO_FOLDER = `tmp/body-photos/${USER_ID}/${JOB_ID}/`;
const FRONT_PHOTO_KEY = `${PHOTO_FOLDER}front.jpg`;
const SIDE_PHOTO_KEY = `${PHOTO_FOLDER}side.jpg`;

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
    processingJob: {
      updateManyAndReturn: vi.fn(async () => []),
      create: vi.fn(async () => ({ id: JOB_ID })),
      updateMany: vi.fn(async () => ({ count: 1 })),
      findFirst: vi.fn(async () => null),
    },
    bodyMetrics: {
      findUnique: vi.fn(async () => ({ height: DECLARED_HEIGHT_CM, source: 'manual' })),
    },
  };
  const storage = {
    uploadSanitized: vi.fn(
      async (_file: Express.Multer.File, keyPrefix: string) => `${keyPrefix}.jpg`,
    ),
    deletePrefix: vi.fn(async () => undefined),
  };
  const events = { emit: vi.fn() };
  return { prisma, storage, events };
}

describe('body:measure fixture capture', () => {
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
    const bodyDetectService = new BodyDetectService(
      dependencies.prisma as unknown as PrismaService,
      dependencies.storage as unknown as StorageService,
      queueService,
      dependencies.events as unknown as EventEmitter2,
    );

    try {
      const captureStartedAt = Date.now();
      const result = await bodyDetectService.detect(
        USER_ID,
        { frontPhoto: FRONT_FILE, sidePhoto: SIDE_FILE },
        { referenceObject: REFERENCE_OBJECT },
        TRACE_ID,
      );
      const captureFinishedAt = Date.now();

      expect(result).toEqual({ jobId: JOB_ID, status: 'QUEUED', estimatedSeconds: 20 });
      expect(dependencies.storage.uploadSanitized).toHaveBeenCalledTimes(2);
      expect(dependencies.storage.uploadSanitized).toHaveBeenNthCalledWith(
        1,
        FRONT_FILE,
        `${PHOTO_FOLDER}front`,
      );
      expect(dependencies.storage.uploadSanitized).toHaveBeenNthCalledWith(
        2,
        SIDE_FILE,
        `${PHOTO_FOLDER}side`,
      );
      expect(capturedAdds).toHaveLength(1);
      const captured = capturedAdds[0];
      if (!captured) throw new Error('Queue.add() did not capture a body-measure job');
      expect(captured.queueName).toBe(QUEUE_NAMES.BODY);
      expect(captured.jobName).toBe(JOB_TYPES.BODY_MEASURE);

      const envelope = jobEnvelopeSchema.parse(captured.data);
      expect(captured.data).toEqual(envelope);
      expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
      expect(envelope.jobId).toBe(JOB_ID);
      expect(envelope.traceId).toBe(TRACE_ID);
      expect(envelope.userId).toBe(USER_ID);
      const enqueuedAt = Date.parse(envelope.enqueuedAt);
      expect(enqueuedAt).toBeGreaterThanOrEqual(captureStartedAt);
      expect(enqueuedAt).toBeLessThanOrEqual(captureFinishedAt);

      const data = bodyMeasureDataSchema.parse(envelope.data);
      expect(data).toEqual({
        frontPhotoKey: FRONT_PHOTO_KEY,
        sidePhotoKey: SIDE_PHOTO_KEY,
        referenceObject: REFERENCE_OBJECT,
        declaredHeightCm: DECLARED_HEIGHT_CM,
      });
      expect(captured.options).toEqual({ jobId: envelope.jobId });
      expect(captured.options?.jobId).toBe(envelope.jobId);

      const normalizedEnvelope = { ...envelope, enqueuedAt: FIXTURE_TIMESTAMP };
      const serializedEnvelope = JSON.stringify(normalizedEnvelope, null, 2);
      if (serializedEnvelope === undefined) {
        throw new Error('Queue.add() envelope could not be serialized as JSON');
      }

      await mkdir(dirname(FIXTURE_PATH), { recursive: true });
      const overwrite = process.env.BL096_OVERWRITE_BODY_MEASURE_FIXTURE === '1';
      try {
        await writeFile(FIXTURE_PATH, `${serializedEnvelope}\n`, {
          encoding: 'utf8',
          flag: overwrite ? 'w' : 'wx',
        });
      } catch (error) {
        if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(
            'Fixture already exists. To deliberately replace it, run ' +
              '`pnpm --filter @serendeva/api capture:body-measure-fixture:overwrite`.',
          );
        }
        throw error;
      }
    } finally {
      await queueService.onModuleDestroy();
    }
  });
});
