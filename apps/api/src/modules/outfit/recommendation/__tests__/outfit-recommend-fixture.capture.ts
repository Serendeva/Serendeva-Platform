import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  jobEnvelopeSchema,
  outfitRecommendDataSchema,
  QUEUE_NAMES,
} from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { QueueService } from '../../../../infrastructure/queue/queue.service';
import type { OutfitViewService } from '../../outfit-view.service';
import { RecommendationInputService } from '../recommendation-input.service';
import { RecommendationService } from '../recommendation.service';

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
  '../../packages/types/fixtures/jobs/outfit-recommend.json',
);
const JOB_ID = 'fixture-job-outfit-recommend';
const TRACE_ID = 'fixture-trace-outfit-recommend';
const USER_ID = 'fixture-user-outfit-recommend';
const NOW = new Date('2026-10-19T09:30:00.000Z');
const WORN_AT = new Date('2026-10-17T07:00:00.000Z');
const GARMENT_WORN_AT = new Date('2026-10-10T08:00:00.000Z');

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
    user: {
      findUnique: vi.fn(async () => ({ skinTone: '#c68642' })),
    },
    userPreference: {
      findMany: vi.fn(async () => [
        { key: 'preferred_styles', value: ['CASUAL'] },
        { key: 'disliked_colors', value: ['#ff0000'] },
      ]),
    },
    garment: {
      count: vi.fn(async () => 1),
      findMany: vi.fn(async () => [
        {
          id: 'fixture-garment-outfit-recommend',
          category: 'TOP',
          style: 'CASUAL',
          season: ['SUMMER'],
          primaryColor: '#112233',
          secondaryColor: null,
          colorPalette: ['#112233'],
          fabric: 'cotton',
          tags: ['linen'],
          wearCount: 3,
          lastWornAt: GARMENT_WORN_AT,
          isFavorite: true,
        },
      ]),
    },
    outfitHistory: {
      findMany: vi.fn(async () => [
        {
          outfitId: 'fixture-worn-outfit-outfit-recommend',
          wornAt: WORN_AT,
          outfit: {
            items: [{ garmentId: 'fixture-garment-outfit-recommend' }, { garmentId: null }],
          },
        },
      ]),
    },
    processingJob: {
      updateManyAndReturn: vi.fn(async () => []),
      findFirst: vi.fn(async () => null),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({ id: JOB_ID })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const events = { emit: vi.fn() };
  const view = { toResponses: vi.fn(async () => []) };
  return { prisma, events, view };
}

describe('outfit:recommend fixture capture', () => {
  beforeEach(() => {
    capturedAdds.length = 0;
  });

  it('captures the real input builder and producer envelope at BullMQ Queue.add()', async () => {
    const dependencies = makeProducerDependencies();
    const inputService = new RecommendationInputService(
      dependencies.prisma as unknown as PrismaService,
    );
    const buildSpy = vi.spyOn(inputService, 'build');
    const config = {
      get: (key: string): string | undefined =>
        key === 'redis.url' ? 'redis://127.0.0.1:6379' : undefined,
    } as ConfigService;
    const queueService = new QueueService(config);
    const recommendationService = new RecommendationService(
      dependencies.prisma as unknown as PrismaService,
      queueService,
      dependencies.events as unknown as EventEmitter2,
      inputService,
      dependencies.view as unknown as OutfitViewService,
    );

    try {
      const captureStartedAt = Date.now();
      const result = await recommendationService.getDaily(
        USER_ID,
        { refresh: false },
        TRACE_ID,
        NOW,
      );
      const captureFinishedAt = Date.now();

      expect(result).toEqual({ kind: 'queued', jobId: JOB_ID });
      expect(buildSpy).toHaveBeenCalledOnce();
      expect(buildSpy).toHaveBeenCalledWith(USER_ID, NOW);
      expect(dependencies.prisma.processingJob.create).toHaveBeenCalledOnce();
      expect(capturedAdds).toHaveLength(1);
      const captured = capturedAdds[0];
      if (!captured) throw new Error('Queue.add() did not capture an outfit recommendation job');
      expect(captured.queueName).toBe(QUEUE_NAMES.OUTFIT);
      expect(captured.jobName).toBe(JOB_TYPES.OUTFIT_RECOMMEND);

      const envelope = jobEnvelopeSchema.parse(captured.data);
      expect(captured.data).toEqual(envelope);
      expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
      expect(envelope.jobId).toBe(JOB_ID);
      expect(envelope.traceId).toBe(TRACE_ID);
      expect(envelope.userId).toBe(USER_ID);
      const enqueuedAt = Date.parse(envelope.enqueuedAt);
      expect(enqueuedAt).toBeGreaterThanOrEqual(captureStartedAt);
      expect(enqueuedAt).toBeLessThanOrEqual(captureFinishedAt);

      const data = outfitRecommendDataSchema.parse(envelope.data);
      expect(data).toMatchObject({
        requestType: 'DAILY',
        date: '2026-10-19',
        occasion: null,
        calendarEventId: null,
        weather: null,
        constraints: {
          includeVendorItems: false,
          budget: null,
          currency: 'USD',
          maxResults: 5,
        },
        user: {
          id: USER_ID,
          skinTone: '#c68642',
          preferences: { preferredStyles: ['CASUAL'], dislikedColors: ['#FF0000'] },
        },
        garments: [
          {
            id: 'fixture-garment-outfit-recommend',
            category: 'TOP',
            style: 'CASUAL',
            season: ['SUMMER'],
            primaryColor: '#112233',
            secondaryColor: null,
            colorPalette: ['#112233'],
            fabric: 'cotton',
            tags: ['linen'],
            wearCount: 3,
            lastWornAt: '2026-10-10T08:00:00.000Z',
            isFavorite: true,
          },
        ],
        recentOutfits: [
          {
            outfitId: 'fixture-worn-outfit-outfit-recommend',
            garmentIds: ['fixture-garment-outfit-recommend'],
            wornAt: '2026-10-17T07:00:00.000Z',
          },
        ],
        catalogCandidates: [],
      });
      expect(captured.options?.jobId).toBe(envelope.jobId);

      const normalizedEnvelope = { ...envelope, enqueuedAt: FIXTURE_TIMESTAMP };
      const serializedEnvelope = JSON.stringify(normalizedEnvelope, null, 2);
      if (serializedEnvelope === undefined) {
        throw new Error('Queue.add() envelope could not be serialized as JSON');
      }

      await mkdir(dirname(FIXTURE_PATH), { recursive: true });
      const overwrite = process.env.BL096_OVERWRITE_OUTFIT_RECOMMEND_FIXTURE === '1';
      try {
        await writeFile(FIXTURE_PATH, `${serializedEnvelope}\n`, {
          encoding: 'utf8',
          flag: overwrite ? 'w' : 'wx',
        });
      } catch (error) {
        if (!overwrite && error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(
            'Fixture already exists. To deliberately replace it, run ' +
              '`pnpm --filter @serendeva/api capture:outfit-recommend-fixture:overwrite`.',
          );
        }
        throw error;
      }
    } finally {
      await queueService.onModuleDestroy();
    }
  });
});
