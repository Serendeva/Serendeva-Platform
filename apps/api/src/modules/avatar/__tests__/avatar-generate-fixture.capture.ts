import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import {
  avatarGenerateDataSchema,
  CONTRACT_VERSION,
  JOB_TYPES,
  jobEnvelopeSchema,
  QUEUE_NAMES,
} from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { AvatarService } from '../avatar.service';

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
  '../../packages/types/fixtures/jobs/avatar-generate.json',
);
const JOB_ID = 'fixture-job-avatar-generate';
const TRACE_ID = 'fixture-trace-avatar-generate';
const USER_ID = 'fixture-user-avatar';
const AVATAR_ID = 'fixture-avatar-1';
const SKIN_TONE = '#73543A';
const MEASUREMENTS = {
  heightCm: 174.3,
  chestCm: 91.2,
  waistCm: 77.4,
  hipsCm: 96.1,
  shoulderWidthCm: 43.8,
  armLengthCm: 60.7,
  inseamCm: 80.2,
  neckCircCm: 36.5,
};

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation((name: string) => ({
    add: vi.fn(async (jobName: string, data: unknown, options?: { readonly jobId?: string }) => {
      capturedAdds.push({ queueName: name, jobName, data, options });
    }),
    close: vi.fn(async () => undefined),
  })),
}));

function makePrisma() {
  const avatars = new Map<string, Record<string, unknown>>();
  const bodyMetrics = {
    height: MEASUREMENTS.heightCm,
    chest: MEASUREMENTS.chestCm,
    waist: MEASUREMENTS.waistCm,
    hips: MEASUREMENTS.hipsCm,
    shoulderWidth: MEASUREMENTS.shoulderWidthCm,
    armLength: MEASUREMENTS.armLengthCm,
    inseam: MEASUREMENTS.inseamCm,
    neckCirc: MEASUREMENTS.neckCircCm,
    // These synthetic values are deliberately present to check the producer's projection.
    weight: 68.2,
    footLength: 25.1,
    footWidth: 9.4,
  };

  return {
    avatar: {
      findUnique: vi.fn(async (args: { where: { userId?: string; id?: string } }) => {
        if (args.where.id) return avatars.get(args.where.id) ?? null;
        return [...avatars.values()].find((avatar) => avatar.userId === args.where.userId) ?? null;
      }),
      findUniqueOrThrow: vi.fn(async () => {
        throw new Error('Unexpected avatar.findUniqueOrThrow in initial generation capture');
      }),
      updateMany: vi.fn(
        async (args: {
          where: { userId?: string; id?: string };
          data: Record<string, unknown>;
        }) => {
          const row = args.where.id
            ? avatars.get(args.where.id)
            : [...avatars.values()].find((avatar) => avatar.userId === args.where.userId);
          if (!row) return { count: 0 };
          Object.assign(row, args.data);
          return { count: 1 };
        },
      ),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        const row = {
          id: AVATAR_ID,
          meshKey: null,
          thumbnailKey: null,
          polyCount: null,
          fileSize: null,
          jobId: null,
          errorMessage: null,
          processedAt: null,
          ...args.data,
        };
        avatars.set(AVATAR_ID, row);
        return row;
      }),
      update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = avatars.get(args.where.id);
        if (!row) throw new Error(`Missing synthetic avatar ${args.where.id}`);
        Object.assign(row, args.data);
        return row;
      }),
      delete: vi.fn(async () => ({})),
    },
    bodyMetrics: { findUnique: vi.fn(async () => bodyMetrics) },
    user: { findUnique: vi.fn(async () => ({ skinTone: SKIN_TONE })) },
    processingJob: {
      create: vi.fn(async () => ({ id: JOB_ID })),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
}

function makeStorage() {
  return {
    uploadSanitized: vi.fn(
      async (_file: Express.Multer.File, keyPrefix: string) => `${keyPrefix}.jpg`,
    ),
    deletePrefix: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async (key: string) => `https://example.invalid/${key}`),
  };
}

describe('avatar:generate fixture capture', () => {
  beforeEach(() => {
    capturedAdds.length = 0;
  });

  it('captures the real producer envelope at BullMQ Queue.add()', async () => {
    const prisma = makePrisma();
    const storage = makeStorage();
    const config = {
      get: (key: string): string | undefined =>
        key === 'redis.url' ? 'redis://127.0.0.1:6379' : undefined,
    } as ConfigService;
    const queueService = new QueueService(config);
    const avatarService = new AvatarService(prisma as never, storage as never, queueService);

    try {
      const captureStartedAt = Date.now();
      const avatar = await avatarService.createOrRegenerate(
        USER_ID,
        { frontPhoto: undefined, sidePhoto: undefined },
        TRACE_ID,
      );
      const captureFinishedAt = Date.now();

      expect(avatar.id).toBe(AVATAR_ID);
      expect(avatar.status).toBe('GENERATING');
      expect(storage.uploadSanitized).not.toHaveBeenCalled();
      expect(capturedAdds).toHaveLength(1);
      const captured = capturedAdds[0];
      if (!captured) throw new Error('Queue.add() did not capture an avatar job');
      expect(captured.queueName).toBe(QUEUE_NAMES.AVATAR);
      expect(captured.jobName).toBe(JOB_TYPES.AVATAR_GENERATE);

      const envelope = jobEnvelopeSchema.parse(captured.data);
      expect(captured.data).toEqual(envelope);
      expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
      expect(envelope.jobId).toBe(JOB_ID);
      expect(envelope.traceId).toBe(TRACE_ID);
      expect(envelope.userId).toBe(USER_ID);
      const enqueuedAt = Date.parse(envelope.enqueuedAt);
      expect(enqueuedAt).toBeGreaterThanOrEqual(captureStartedAt);
      expect(enqueuedAt).toBeLessThanOrEqual(captureFinishedAt);

      const data = avatarGenerateDataSchema.parse(envelope.data);
      expect(data).toEqual({
        avatarId: AVATAR_ID,
        measurements: MEASUREMENTS,
        skinTone: SKIN_TONE,
        bodyPhotoKeys: null,
      });
      expect(data.measurements).not.toHaveProperty('weight');
      expect(data.measurements).not.toHaveProperty('footLength');
      expect(data.measurements).not.toHaveProperty('footWidth');
      expect(captured.options?.jobId).toBe(envelope.jobId);

      const normalizedEnvelope = { ...envelope, enqueuedAt: FIXTURE_TIMESTAMP };
      const serializedEnvelope = JSON.stringify(normalizedEnvelope, null, 2);
      if (serializedEnvelope === undefined) {
        throw new Error('Queue.add() envelope could not be serialized as JSON');
      }

      await mkdir(dirname(FIXTURE_PATH), { recursive: true });
      const overwrite = process.env.BL096_OVERWRITE_AVATAR_GENERATE_FIXTURE === '1';
      try {
        await writeFile(FIXTURE_PATH, `${serializedEnvelope}\n`, {
          encoding: 'utf8',
          flag: overwrite ? 'w' : 'wx',
        });
      } catch (error) {
        if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(
            'Fixture already exists. To deliberately replace it, run ' +
              '`pnpm --filter @serendeva/api capture:avatar-generate-fixture:overwrite`.',
          );
        }
        throw error;
      }
    } finally {
      await queueService.onModuleDestroy();
    }
  });
});
