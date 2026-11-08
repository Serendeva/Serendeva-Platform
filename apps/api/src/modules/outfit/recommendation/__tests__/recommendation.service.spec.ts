import type { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@serendeva/database';
import { QUEUE_NAMES, type OutfitRecommendData, type SnapshotPreferences } from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JOB_ENDED_EVENT } from '../../../../infrastructure/queue/job-ended.event';
import type { PrismaService } from '../../../../infrastructure/database/prisma.service';
import type { QueueService } from '../../../../infrastructure/queue/queue.service';
import { RecommendationQuotaExceededException } from '../../exceptions/outfit.exceptions';
import type { OutfitViewService } from '../../outfit-view.service';
import { DAILY_RUN_QUOTA, STALE_RUN_MS } from '../recommendation.constants';
import type { RecommendationInputService } from '../recommendation-input.service';
import { RecommendationService } from '../recommendation.service';

const NOW = new Date('2026-10-19T09:30:00.000Z');
const DAY_START = new Date('2026-10-19T00:00:00.000Z');
const USER = 'u_1';
const DATA = { requestType: 'DAILY', date: '2026-10-19' } as unknown as OutfitRecommendData;

function make(
  opts: {
    garments?: number;
    stale?: Array<{ id: string }>;
    cachedJob?: { result: unknown; payload?: unknown } | null;
    /** The caller's preferences as stored right now. */
    prefs?: SnapshotPreferences;
    outfits?: Array<{ id: string; matchScore: number | null }>;
    activeJob?: { id: string } | null;
    runsToday?: number;
  } = {},
) {
  const prisma = {
    garment: { count: vi.fn(async (_a: unknown) => opts.garments ?? 3) },
    outfit: { findMany: vi.fn(async (_a: unknown) => opts.outfits ?? []) },
    processingJob: {
      updateManyAndReturn: vi.fn(async (_a: unknown) => opts.stale ?? []),
      findFirst: vi.fn(async (a: { where: { status?: unknown } }) =>
        // the cache lookup asks for COMPLETED, the active-run lookup for the active statuses
        a.where.status === 'COMPLETED' ? (opts.cachedJob ?? null) : (opts.activeJob ?? null),
      ),
      count: vi.fn(async (_a: unknown) => opts.runsToday ?? 0),
      create: vi.fn(async (_a: unknown) => ({ id: 'job_new' })),
      updateMany: vi.fn(async (_a: unknown) => ({ count: 1 })),
    },
  };
  const queue = {
    enqueue: vi.fn(async (..._a: unknown[]) => undefined),
    removeJob: vi.fn(async (..._a: unknown[]) => undefined),
  };
  const events = { emit: vi.fn() };
  const input = {
    build: vi.fn(async () => ({ data: DATA, garmentCount: opts.garments ?? 3 })),
    loadPreferences: vi.fn(async (_userId: string) => opts.prefs ?? {}),
  };
  const view = {
    toResponses: vi.fn(async (rows: ReadonlyArray<{ id: string }>) =>
      rows.map((r) => ({ id: r.id })),
    ),
  };
  const service = new RecommendationService(
    prisma as unknown as PrismaService,
    queue as unknown as QueueService,
    events as unknown as EventEmitter2,
    input as unknown as RecommendationInputService,
    view as unknown as OutfitViewService,
  );
  const getDaily = (refresh = false) => service.getDaily(USER, { refresh }, 'trace_1', NOW);
  return { prisma, queue, events, input, view, service, getDaily };
}

describe('RecommendationService.getDaily', () => {
  beforeEach(() => vi.clearAllMocks());

  it('answers an empty list, starting nothing and spending no quota, when the closet has no READY garment', async () => {
    const { getDaily, prisma, queue, input } = make({ garments: 0 });
    await expect(getDaily()).resolves.toEqual({ kind: 'ready', outfits: [] });
    expect(prisma.garment.count).toHaveBeenCalledWith({ where: { userId: USER, status: 'READY' } });
    expect(prisma.processingJob.create).not.toHaveBeenCalled();
    expect(prisma.processingJob.count).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(input.build).not.toHaveBeenCalled();
  });

  describe('stale runs', () => {
    it("fails this user's runs still in flight after ten minutes, announces each once and dequeues it", async () => {
      const { getDaily, prisma, events, queue } = make({
        stale: [{ id: 'old_1' }, { id: 'old_2' }],
      });
      await getDaily();

      const call = prisma.processingJob.updateManyAndReturn.mock.calls[0]?.[0] as {
        where: { queuedAt: { lt: Date } };
      };
      expect(call).toMatchObject({
        where: {
          userId: USER,
          type: 'outfit:recommend',
          status: { in: ['QUEUED', 'PROCESSING'] },
          queuedAt: { lt: new Date(NOW.getTime() - STALE_RUN_MS) },
        },
        data: expect.objectContaining({ status: 'FAILED', errorCode: 'TIMED_OUT' }),
        select: { id: true },
      });
      expect(events.emit).toHaveBeenCalledTimes(2);
      expect(events.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, { jobId: 'old_1', userId: USER });
      expect(events.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, { jobId: 'old_2', userId: USER });
      expect(queue.removeJob).toHaveBeenCalledWith(QUEUE_NAMES.OUTFIT, 'old_1');
      expect(queue.removeJob).toHaveBeenCalledWith(QUEUE_NAMES.OUTFIT, 'old_2');
    });

    it('announces nothing when nothing is stale, and survives a listener that throws', async () => {
      const quiet = make();
      await quiet.getDaily();
      expect(quiet.events.emit).not.toHaveBeenCalled();

      const noisy = make({ stale: [{ id: 'old_1' }, { id: 'old_2' }] });
      noisy.events.emit.mockImplementationOnce(() => {
        throw new Error('listener blew up');
      });
      await expect(noisy.getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
      expect(noisy.queue.removeJob).toHaveBeenCalledTimes(2);
    });
  });

  describe('cache', () => {
    it("serves today's completed run as its outfits, owner-scoped, best match first", async () => {
      const { getDaily, prisma, view } = make({
        cachedJob: { result: { outfitIds: ['o_1', 'o_2', 'o_3'], modelVersion: 'fim-1' } },
        outfits: [
          { id: 'o_1', matchScore: 60 },
          { id: 'o_2', matchScore: null },
          { id: 'o_3', matchScore: 90 },
        ],
      });

      const result = await getDaily();

      expect(result).toEqual({
        kind: 'ready',
        outfits: [{ id: 'o_3' }, { id: 'o_1' }, { id: 'o_2' }],
      });
      expect(prisma.processingJob.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: USER,
            type: 'outfit:recommend',
            entityId: 'DAILY',
            status: 'COMPLETED',
            completedAt: { gte: DAY_START },
          },
          orderBy: { completedAt: 'desc' },
        }),
      );
      expect(prisma.outfit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER, id: { in: ['o_1', 'o_2', 'o_3'] } } }),
      );
      expect(view.toResponses).toHaveBeenCalledTimes(1);
      expect(prisma.processingJob.create).not.toHaveBeenCalled();
    });

    it('treats an empty completed run as a valid answer instead of queueing again', async () => {
      const { getDaily, prisma } = make({
        cachedJob: { result: { outfitIds: [], modelVersion: 'fim-1' } },
      });
      await expect(getDaily()).resolves.toEqual({ kind: 'ready', outfits: [] });
      expect(prisma.processingJob.create).not.toHaveBeenCalled();
    });

    it('ignores a cached run whose stored result is not the safe shape', async () => {
      const { getDaily, prisma } = make({ cachedJob: { result: { outfits: [] } } });
      await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
      expect(prisma.processingJob.create).toHaveBeenCalledTimes(1);
    });

    describe('when the preferences changed since the cached run was built', () => {
      const RUN = { outfitIds: ['o_1'], modelVersion: 'fim-1' };
      const withPrefs = (preferences: unknown): { result: unknown; payload: unknown } => ({
        result: RUN,
        payload: { user: { id: USER, preferences } },
      });

      it('starts a fresh run instead of serving the stale set', async () => {
        const { getDaily, prisma, input } = make({
          cachedJob: withPrefs({ preferredStyles: ['FORMAL'] }),
          prefs: { preferredStyles: ['CASUAL'] },
        });
        await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
        expect(input.loadPreferences).toHaveBeenCalledWith(USER);
        expect(prisma.outfit.findMany).not.toHaveBeenCalled();
        expect(prisma.processingJob.create).toHaveBeenCalledTimes(1);
      });

      it.each<[string, SnapshotPreferences, SnapshotPreferences]>([
        [
          'a style was added',
          { preferredStyles: ['CASUAL'] },
          { preferredStyles: ['CASUAL', 'SPORTY'] },
        ],
        ['a colour was disliked', {}, { dislikedColors: ['#FF0000'] }],
        [
          'every preference was cleared',
          { preferredStyles: ['CASUAL'], dislikedColors: ['#FF0000'] },
          {},
        ],
        [
          'the order of styles changed',
          { preferredStyles: ['CASUAL', 'SPORTY'] },
          { preferredStyles: ['SPORTY', 'CASUAL'] },
        ],
      ])('treats the cache as stale when %s', async (_what, inRun, now) => {
        const { getDaily, prisma } = make({ cachedJob: withPrefs(inRun), prefs: now });
        await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
        expect(prisma.processingJob.create).toHaveBeenCalledTimes(1);
      });

      it('still serves the cache when nothing changed, however the empty case is written', async () => {
        const same = make({
          cachedJob: withPrefs({ preferredStyles: ['CASUAL'], dislikedColors: ['#ff0000'] }),
          prefs: { preferredStyles: ['CASUAL'], dislikedColors: ['#FF0000'] },
          outfits: [{ id: 'o_1', matchScore: 80 }],
        });
        await expect(same.getDaily()).resolves.toEqual({ kind: 'ready', outfits: [{ id: 'o_1' }] });
        expect(same.prisma.processingJob.create).not.toHaveBeenCalled();

        for (const stored of [{}, undefined, 'junk']) {
          const empty = make({ cachedJob: withPrefs(stored), prefs: {} });
          await expect(empty.getDaily()).resolves.toMatchObject({ kind: 'ready' });
        }
      });

      it('reads the cached run snapshot but looks up preferences only when there is a cached run', async () => {
        const miss = make({ cachedJob: null });
        await miss.getDaily();
        expect(miss.input.loadPreferences).not.toHaveBeenCalled();

        const hit = make({ cachedJob: withPrefs({}) });
        await hit.getDaily();
        expect(hit.prisma.processingJob.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ select: { result: true, payload: true } }),
        );
      });

      it('reuses a run already in flight rather than starting another', async () => {
        const { getDaily, prisma } = make({
          cachedJob: withPrefs({ preferredStyles: ['FORMAL'] }),
          prefs: {},
          activeJob: { id: 'job_active' },
        });
        await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_active' });
        expect(prisma.processingJob.create).not.toHaveBeenCalled();
      });

      it("serves the stale set rather than a 429 once the day's runs are spent", async () => {
        const { getDaily, prisma } = make({
          cachedJob: withPrefs({ preferredStyles: ['FORMAL'] }),
          prefs: {},
          runsToday: DAILY_RUN_QUOTA,
          outfits: [{ id: 'o_1', matchScore: 80 }],
        });
        await expect(getDaily()).resolves.toEqual({ kind: 'ready', outfits: [{ id: 'o_1' }] });
        expect(prisma.processingJob.create).not.toHaveBeenCalled();
      });

      it('still refuses with the quota error when there is nothing cached to fall back on', async () => {
        const { getDaily } = make({ cachedJob: null, runsToday: DAILY_RUN_QUOTA });
        await expect(getDaily()).rejects.toBeInstanceOf(RecommendationQuotaExceededException);
      });
    });

    it('skips the cache on refresh and starts a new run', async () => {
      const { getDaily, prisma } = make({
        cachedJob: { result: { outfitIds: ['o_1'], modelVersion: 'fim-1' } },
      });
      await expect(getDaily(true)).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
      const cacheLookups = prisma.processingJob.findFirst.mock.calls.filter(
        ([a]) => (a as { where: { status?: unknown } }).where.status === 'COMPLETED',
      );
      expect(cacheLookups).toHaveLength(0);
    });
  });

  it('reuses a run that is already in flight (even on refresh) instead of starting another', async () => {
    const { getDaily, prisma, queue } = make({ activeJob: { id: 'job_active' } });
    await expect(getDaily(true)).resolves.toEqual({ kind: 'queued', jobId: 'job_active' });
    expect(prisma.processingJob.create).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  describe('quota', () => {
    it("refuses the run once the day's quota is spent, counting failed runs but not ones that never reached the worker", async () => {
      const { getDaily, prisma, queue } = make({ runsToday: DAILY_RUN_QUOTA });
      await expect(getDaily()).rejects.toBeInstanceOf(RecommendationQuotaExceededException);
      expect(prisma.processingJob.count).toHaveBeenCalledWith({
        where: {
          userId: USER,
          type: 'outfit:recommend',
          queuedAt: { gte: DAY_START },
          OR: [{ errorCode: null }, { errorCode: { not: 'ENQUEUE_FAILED' } }],
        },
      });
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('allows the last run of the day', async () => {
      const { getDaily } = make({ runsToday: DAILY_RUN_QUOTA - 1 });
      await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });
    });
  });

  describe('starting a run', () => {
    it('stores the job first, then queues exactly the stored snapshot under the same id', async () => {
      const { getDaily, prisma, queue, input } = make();

      await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_new' });

      expect(input.build).toHaveBeenCalledWith(USER, NOW);
      expect(prisma.processingJob.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'outfit:recommend',
          status: 'QUEUED',
          userId: USER,
          entityType: 'suggestions',
          entityId: 'DAILY',
          traceId: 'trace_1',
          payload: DATA,
          inputHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        }),
        select: { id: true },
      });
      expect(queue.enqueue).toHaveBeenCalledWith(
        QUEUE_NAMES.OUTFIT,
        'outfit:recommend',
        'job_new',
        'trace_1',
        USER,
        DATA,
      );
      expect(prisma.processingJob.create.mock.invocationCallOrder[0]).toBeLessThan(
        queue.enqueue.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it('hands back the run another request just started when the unique index says one is active', async () => {
      const { getDaily, prisma, queue } = make();
      prisma.processingJob.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
      );
      prisma.processingJob.findFirst.mockResolvedValueOnce(null); // no completed run today
      prisma.processingJob.findFirst.mockResolvedValueOnce(null); // none active before the race
      prisma.processingJob.findFirst.mockResolvedValueOnce({ id: 'job_race' }); // the winner

      await expect(getDaily()).resolves.toEqual({ kind: 'queued', jobId: 'job_race' });
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('marks the run failed, frees the slot and rethrows when queueing fails, without announcing it', async () => {
      const { getDaily, prisma, queue, events } = make();
      const boom = new Error('redis down');
      queue.enqueue.mockRejectedValueOnce(boom);

      await expect(getDaily()).rejects.toBe(boom);

      expect(prisma.processingJob.updateMany).toHaveBeenCalledWith({
        where: { id: 'job_new', status: { in: ['QUEUED', 'PROCESSING'] } },
        data: expect.objectContaining({ status: 'FAILED', errorCode: 'ENQUEUE_FAILED' }),
      });
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('rethrows an unexpected database error untouched', async () => {
      const { getDaily, prisma } = make();
      const boom = new Error('db down');
      prisma.processingJob.create.mockRejectedValueOnce(boom);
      await expect(getDaily()).rejects.toBe(boom);
    });
  });
});
