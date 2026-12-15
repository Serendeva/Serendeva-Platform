import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JobAlreadyActiveException } from '../../../../common/exceptions/job-already-active.exception';
import { ConcurrentRequestsException } from '../../../../common/exceptions/concurrent-requests.exception';
import { JobQueueLimitException } from '../../../../common/exceptions/job-queue-limit.exception';
import type { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT } from '../../../../infrastructure/queue/job-ended.event';
import type { QueueService } from '../../../../infrastructure/queue/queue.service';
import type { StorageService } from '../../../../infrastructure/storage/storage.service';
import { OutfitNotFoundException } from '../../../outfit/exceptions/outfit.exceptions';
import {
  TRY_ON_CLAIM_ATTEMPTS,
  TRY_ON_CLAIM_BACKOFF_MS,
  TRY_ON_ESTIMATED_SECONDS,
  TRY_ON_MAX_ACTIVE_PER_USER,
  TRY_ON_STALE_PROCESSING_MS,
  TRY_ON_STALE_QUEUED_MS,
} from '../../avatar.config';
import { AvatarNotFoundException } from '../../exceptions/avatar.exceptions';
import {
  AvatarNotReadyException,
  OutfitNotReadyException,
  TryOnUnavailableException,
} from '../../exceptions/try-on.exceptions';
import { buildTryOnInput } from '../try-on-input';
import { TryOnService } from '../try-on.service';

const USER = 'u_1';
const NOW = new Date('2026-10-18T12:00:00.000Z');
const PROCESSED_AT = new Date('2026-10-01T10:00:00.000Z');

const AVATAR = {
  id: 'a_1',
  status: 'READY',
  meshKey: 'users/u_1/avatar/a_1/model.glb',
  processedAt: PROCESSED_AT,
};

function outfitRow(overrides: { items?: unknown[] } = {}) {
  return {
    id: 'o_1',
    items: overrides.items ?? [
      {
        id: 'oi_1',
        category: 'TOP',
        garmentId: 'g_1',
        catalogItemId: null,
        garment: {
          userId: USER,
          status: 'READY',
          processedImageKey: 'users/u_1/garments/g_1/processed.webp',
          processedAt: new Date('2026-09-01T08:00:00.000Z'),
          asset3D: null,
        },
        catalogItem: null,
      },
    ],
  };
}

const REQUEST = { outfitId: 'o_1', output: 'BOTH', pose: 'FRONT_STANDING' } as const;

function expectedInput() {
  const outfit = outfitRow();
  return buildTryOnInput({
    userId: USER,
    avatar: { id: AVATAR.id, meshKey: AVATAR.meshKey, processedAt: PROCESSED_AT },
    outfit: { id: outfit.id, items: outfit.items as never },
    options: { output: 'BOTH', pose: 'FRONT_STANDING' },
  });
}

function makeDeps(
  opts: {
    avatar?: typeof AVATAR | null;
    outfit?: ReturnType<typeof outfitRow> | null;
    render?: Record<string, unknown> | null;
    /** What each successive look at the render cache finds (the last answer repeats). Overrides `render`. */
    renders?: Array<Record<string, unknown> | null>;
    /** Makes deleting an unneeded job row fail. */
    deleteFails?: boolean;
    activeCount?: number;
    staleJobs?: Array<{ id: string }>;
    /** The `TRY_ON_ENABLED` switch. On unless a test turns it off. */
    enabled?: boolean;
  } = {},
) {
  const jobs: Array<Record<string, unknown>> = [];
  const prisma = {
    avatar: {
      findUnique: vi.fn(async () => (opts.avatar === undefined ? AVATAR : opts.avatar)),
    },
    outfit: {
      findFirst: vi.fn(async (_args: unknown) =>
        opts.outfit === undefined ? outfitRow() : opts.outfit,
      ),
    },
    tryOnRender: {
      findUnique: vi.fn(async (_args: unknown) => {
        if (!opts.renders) return opts.render ?? null;
        const next = opts.renders.length > 1 ? opts.renders.shift() : opts.renders[0];
        return next ?? null;
      }),
    },
    processingJob: {
      updateManyAndReturn: vi.fn(async (_args: unknown) => opts.staleJobs ?? []),
      updateMany: vi.fn(async (_args: unknown) => ({ count: 0 })),
      deleteMany: vi.fn(async (_args: unknown) => {
        if (opts.deleteFails) throw new Error('db down');
        return { count: 1 };
      }),
      count: vi.fn(async (_args: unknown) => opts.activeCount ?? 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `job_${jobs.length + 1}`, ...data };
        jobs.push(row);
        return row;
      }),
    },
  };
  const transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>, _options?: unknown) =>
    fn(prisma),
  );
  Object.assign(prisma, { $transaction: transaction });
  const storage = { getSignedUrl: vi.fn(async (key: string) => `https://signed.test/${key}`) };
  const queue = { enqueue: vi.fn(async () => undefined), removeJob: vi.fn(async () => undefined) };
  const events = { emit: vi.fn() };
  const config = { get: vi.fn(() => opts.enabled ?? true) };
  const service = new TryOnService(
    prisma as unknown as PrismaService,
    storage as unknown as StorageService,
    queue as unknown as QueueService,
    events as unknown as EventEmitter2,
    config as unknown as ConfigService,
  );
  return { prisma, transaction, storage, queue, events, service, jobs };
}

describe('TryOnService.request', () => {
  beforeEach(() => {
    // Only Date is faked: retry back-off uses real (tiny) timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  describe('when try-on is switched off (TRY_ON_ENABLED=false)', () => {
    it('answers 503 TRY_ON_UNAVAILABLE and makes no job, no transaction and no queue entry', async () => {
      const { service, prisma, transaction, queue, storage } = makeDeps({ enabled: false });
      const error = await service.request(USER, REQUEST, 't').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TryOnUnavailableException);
      expect((error as TryOnUnavailableException).getStatus()).toBe(503);
      expect(prisma.processingJob.create).not.toHaveBeenCalled();
      expect(prisma.processingJob.updateManyAndReturn).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
    });

    it('answers the same for a user with no avatar, so the switch is not an account probe', async () => {
      const { service } = makeDeps({ enabled: false, avatar: null });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        TryOnUnavailableException,
      );
    });

    it('does not serve a cached render either: the feature is off, not just the worker', async () => {
      const { service } = makeDeps({ enabled: false, render: { id: 'r_1' } });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        TryOnUnavailableException,
      );
    });
  });

  describe('preconditions', () => {
    it('404s AVATAR_NOT_FOUND when the user has no avatar', async () => {
      const { service, queue } = makeDeps({ avatar: null });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        AvatarNotFoundException,
      );
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'GENERATING', 'FAILED'])(
      '409s AVATAR_NOT_READY for a %s avatar',
      async (status) => {
        const { service, queue, prisma } = makeDeps({ avatar: { ...AVATAR, status } });
        await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
          AvatarNotReadyException,
        );
        expect(prisma.processingJob.create).not.toHaveBeenCalled();
        expect(queue.enqueue).not.toHaveBeenCalled();
      },
    );

    it('409s AVATAR_NOT_READY when a READY avatar has no mesh key', async () => {
      const { service } = makeDeps({ avatar: { ...AVATAR, meshKey: null as never } });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        AvatarNotReadyException,
      );
    });

    it('404s OUTFIT_NOT_FOUND for a missing or foreign outfit, scoping the lookup by user', async () => {
      const { service, prisma, queue } = makeDeps({ outfit: null });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        OutfitNotFoundException,
      );
      expect(prisma.outfit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'o_1', userId: USER } }),
      );
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('409s OUTFIT_NOT_READY when no item is renderable', async () => {
      const outfit = outfitRow({
        items: [
          {
            id: 'oi_1',
            category: 'TOP',
            garmentId: 'g_1',
            catalogItemId: null,
            garment: {
              userId: USER,
              status: 'PROCESSING',
              processedImageKey: null,
              processedAt: null,
              asset3D: null,
            },
            catalogItem: null,
          },
        ],
      });
      const { service, queue } = makeDeps({ outfit });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        OutfitNotReadyException,
      );
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('409s OUTFIT_NOT_READY for an empty outfit', async () => {
      const { service } = makeDeps({ outfit: outfitRow({ items: [] }) });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        OutfitNotReadyException,
      );
    });

    it("never renders another user's garment that somehow sits in the outfit", async () => {
      const outfit = outfitRow({
        items: [
          {
            id: 'oi_1',
            category: 'TOP',
            garmentId: 'g_x',
            catalogItemId: null,
            garment: {
              userId: 'u_other',
              status: 'READY',
              processedImageKey: 'k',
              processedAt: null,
              asset3D: null,
            },
            catalogItem: null,
          },
        ],
      });
      const { service } = makeDeps({ outfit });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        OutfitNotReadyException,
      );
    });

    it('loads outfit items in a deterministic order (createdAt, id)', async () => {
      const { service, prisma } = makeDeps();
      await service.request(USER, REQUEST, 't');
      const arg = prisma.outfit.findFirst.mock.calls[0]?.[0] as unknown as {
        select: { items: { orderBy: unknown } };
      };
      expect(arg.select.items.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    });
  });

  describe('cache', () => {
    const fresh = () => ({
      avatarId: 'a_1',
      outfitId: 'o_1',
      contentHash: expectedInput().contentHash,
      previewKey: 'users/u_1/outfits/o_1/try-on/job_0/preview.webp',
      sceneKey: 'users/u_1/outfits/o_1/try-on/job_0/scene.glb',
      thumbnailKey: null,
    });

    it('serves a matching render as 200 with signed URLs and enqueues nothing', async () => {
      const { service, queue, prisma } = makeDeps({ render: fresh() });
      const result = await service.request(USER, REQUEST, 't');
      expect(result).toEqual({
        kind: 'cached',
        body: {
          avatarId: 'a_1',
          outfitId: 'o_1',
          previewUrl: 'https://signed.test/users/u_1/outfits/o_1/try-on/job_0/preview.webp',
          sceneUrl: 'https://signed.test/users/u_1/outfits/o_1/try-on/job_0/scene.glb',
          thumbnailUrl: null,
          cached: true,
        },
      });
      expect(queue.enqueue).not.toHaveBeenCalled();
      expect(prisma.processingJob.create).not.toHaveBeenCalled();
    });

    it('looks the cache up by user, outfit AND the requested output/pose', async () => {
      const { service, prisma } = makeDeps({ render: fresh() });
      await service.request(
        USER,
        { ...REQUEST, output: 'SCENE', pose: 'THREE_QUARTER_STANDING' },
        't',
      );
      expect(prisma.tryOnRender.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_outfitId_output_pose: {
              userId: USER,
              outfitId: 'o_1',
              output: 'SCENE',
              pose: 'THREE_QUARTER_STANDING',
            },
          },
        }),
      );
    });

    it('treats a render with a different content hash as a miss', async () => {
      const { service, queue } = makeDeps({ render: { ...fresh(), contentHash: 'stale' } });
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(queue.enqueue).toHaveBeenCalledTimes(1);
    });

    it('treats a render made for a different avatar as a miss', async () => {
      const { service } = makeDeps({ render: { ...fresh(), avatarId: 'a_old' } });
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
    });

    describe('a render that finishes while the slot is being claimed', () => {
      // The first look finds nothing. The job that was making the render is then still "active" for as
      // long as its result transaction is open; the claim waits for it, and goes ahead once it has just
      // ended, with a snapshot older than that commit. Only a fresh read after the claim sees the render.
      it('is served instead of being queued a second time, and the slot is given back', async () => {
        const { service, queue, prisma } = makeDeps({ renders: [null, fresh()] });

        const result = await service.request(USER, REQUEST, 't');

        expect(result.kind).toBe('cached');
        expect(queue.enqueue).not.toHaveBeenCalled();
        expect(prisma.processingJob.create).toHaveBeenCalledTimes(1);
        expect(prisma.processingJob.deleteMany).toHaveBeenCalledWith({
          where: { id: 'job_1', status: 'QUEUED' },
        });
      });

      it('is looked for after the claim, not before it', async () => {
        const { service, prisma } = makeDeps({ renders: [null, fresh()] });

        await service.request(USER, REQUEST, 't');

        const lookups = prisma.tryOnRender.findUnique.mock.invocationCallOrder;
        const created = prisma.processingJob.create.mock.invocationCallOrder[0] ?? 0;
        expect(lookups).toHaveLength(2);
        expect(lookups[0]).toBeLessThan(created);
        expect(lookups[1]).toBeGreaterThan(created);
      });

      it('fails the unneeded job instead, if it cannot be deleted, so the outfit is not blocked', async () => {
        const { service, prisma } = makeDeps({ renders: [null, fresh()], deleteFails: true });

        const result = await service.request(USER, REQUEST, 't');

        expect(result.kind).toBe('cached');
        expect(prisma.processingJob.updateMany).toHaveBeenCalledWith({
          where: { id: 'job_1', status: { in: ['QUEUED', 'PROCESSING'] } },
          data: expect.objectContaining({ status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' }),
        });
      });

      it('queues as usual when the second look finds nothing either', async () => {
        const { service, queue, prisma } = makeDeps({ renders: [null, null] });

        const result = await service.request(USER, REQUEST, 't');

        expect(result.kind).toBe('queued');
        expect(queue.enqueue).toHaveBeenCalledTimes(1);
        expect(prisma.processingJob.deleteMany).not.toHaveBeenCalled();
      });
    });

    it('does not let a cached render satisfy a request with different options', async () => {
      const { service } = makeDeps({ render: fresh() });
      const result = await service.request(USER, { ...REQUEST, output: 'PREVIEW' }, 't');
      expect(result.kind).toBe('queued');
    });
  });

  describe('enqueue', () => {
    it('creates the job row first, then enqueues with the same id and the exact payload', async () => {
      const { service, queue, prisma, jobs } = makeDeps();
      const result = await service.request(USER, REQUEST, 'trace_1');
      const { data, contentHash } = expectedInput();

      expect(result).toEqual({
        kind: 'queued',
        body: { jobId: 'job_1', status: 'QUEUED', estimatedSeconds: TRY_ON_ESTIMATED_SECONDS },
      });
      expect(jobs[0]).toMatchObject({
        type: 'avatar:render-try-on',
        status: 'QUEUED',
        traceId: 'trace_1',
        userId: USER,
        entityType: 'outfit',
        entityId: 'o_1',
        inputHash: contentHash,
        payload: data,
      });
      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:render-try-on',
        'job_1',
        'trace_1',
        USER,
        data,
      );
      const createOrder = prisma.processingJob.create.mock.invocationCallOrder[0] ?? 0;
      const enqueueOrder = queue.enqueue.mock.invocationCallOrder[0] ?? 0;
      expect(createOrder).toBeLessThan(enqueueOrder);
    });

    it('maps a unique-index violation to JOB_ALREADY_ACTIVE and enqueues nothing', async () => {
      const { service, queue, prisma } = makeDeps();
      prisma.processingJob.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
      );
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        JobAlreadyActiveException,
      );
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('rethrows unexpected database errors untouched', async () => {
      const { service, prisma } = makeDeps();
      const boom = new Error('db down');
      prisma.processingJob.create.mockRejectedValueOnce(boom);
      await expect(service.request(USER, REQUEST, 't')).rejects.toBe(boom);
    });

    it('marks the job FAILED (freeing the active slot) and rethrows when enqueue fails', async () => {
      const { service, queue, prisma } = makeDeps();
      const boom = new Error('redis down');
      queue.enqueue.mockRejectedValueOnce(boom);
      await expect(service.request(USER, REQUEST, 't')).rejects.toBe(boom);
      expect(prisma.processingJob.updateMany).toHaveBeenCalledWith({
        where: { id: 'job_1', status: { in: ['QUEUED', 'PROCESSING'] } },
        data: expect.objectContaining({ status: 'FAILED', errorCode: 'ENQUEUE_FAILED' }),
      });
    });

    it('still rethrows the enqueue error if marking the job failed also fails', async () => {
      const { service, queue, prisma } = makeDeps();
      const boom = new Error('redis down');
      queue.enqueue.mockRejectedValueOnce(boom);
      // No stale jobs, so the only updateMany is the one marking the job failed (it breaks).
      prisma.processingJob.updateMany.mockRejectedValueOnce(new Error('db also down'));
      await expect(service.request(USER, REQUEST, 't')).rejects.toBe(boom);
    });
  });

  describe('job hygiene and quota', () => {
    it("fails the user's overdue try-on jobs on ANY outfit before counting the quota", async () => {
      const { service, prisma } = makeDeps();
      await service.request(USER, REQUEST, 't');
      const call = prisma.processingJob.updateManyAndReturn.mock.calls[0]?.[0] as unknown as {
        where: { userId: string; type: string; OR: Array<Record<string, unknown>> };
      };
      expect(call.where).toMatchObject({ userId: USER, type: 'avatar:render-try-on' });
      // A lost job on another (or since-deleted) outfit must not hold a quota slot forever.
      expect(call.where).not.toHaveProperty('entityId');
      const sweepOrder = prisma.processingJob.updateManyAndReturn.mock.invocationCallOrder[0] ?? 0;
      expect(sweepOrder).toBeLessThan(prisma.processingJob.count.mock.invocationCallOrder[0] ?? 0);
    });

    it('measures staleness from when work started, not from when it was queued', async () => {
      const { service, prisma } = makeDeps();
      await service.request(USER, REQUEST, 't');
      const call = prisma.processingJob.updateManyAndReturn.mock.calls[0]?.[0] as unknown as {
        where: { OR: Array<Record<string, unknown>> };
      };
      const processingCutoff = new Date(NOW.getTime() - TRY_ON_STALE_PROCESSING_MS);
      const queuedCutoff = new Date(NOW.getTime() - TRY_ON_STALE_QUEUED_MS);
      expect(call.where.OR).toEqual([
        // running too long, counted from the BullMQ `active` event
        { status: 'PROCESSING', startedAt: { lt: processingCutoff } },
        // never observed starting (event missed): fall back to a generous queue-age bound
        { status: 'PROCESSING', startedAt: null, queuedAt: { lt: queuedCutoff } },
        // waiting far longer than any healthy backlog
        { status: 'QUEUED', queuedAt: { lt: queuedCutoff } },
      ]);
      expect(TRY_ON_STALE_QUEUED_MS).toBeGreaterThan(TRY_ON_STALE_PROCESSING_MS);
    });

    it('fails overdue jobs in ONE conditional update that reports exactly which rows it changed, then drops them from the queue', async () => {
      const { service, prisma, queue } = makeDeps({
        staleJobs: [{ id: 'old_1' }, { id: 'old_2' }],
      });
      await service.request(USER, REQUEST, 't');
      // The overdue predicate is evaluated by the UPDATE itself, so a job that started or finished
      // meanwhile is never failed, and only the rows really changed come back.
      expect(prisma.processingJob.updateManyAndReturn).toHaveBeenCalledTimes(1);
      expect(prisma.processingJob.updateManyAndReturn).toHaveBeenCalledWith({
        where: { userId: USER, type: 'avatar:render-try-on', OR: expect.any(Array) },
        data: expect.objectContaining({ status: 'FAILED', errorCode: 'TIMED_OUT' }),
        select: { id: true },
      });
      expect(queue.removeJob).toHaveBeenCalledWith('avatar', 'old_1');
      expect(queue.removeJob).toHaveBeenCalledWith('avatar', 'old_2');
    });

    it('announces each job it reaped, to its owner, so a stuck spinner gets its job:failed', async () => {
      const { service, events } = makeDeps({ staleJobs: [{ id: 'old_1' }, { id: 'old_2' }] });
      await service.request(USER, REQUEST, 't');
      expect(events.emit).toHaveBeenCalledTimes(2);
      expect(events.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, { jobId: 'old_1', userId: USER });
      expect(events.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, { jobId: 'old_2', userId: USER });
    });

    it('announces nothing and leaves the queue alone when nothing is overdue', async () => {
      const { service, queue, events } = makeDeps();
      await service.request(USER, REQUEST, 't');
      expect(queue.removeJob).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('still serves the request if removing an overdue job from the queue fails', async () => {
      const { service, queue } = makeDeps({ staleJobs: [{ id: 'old_1' }] });
      queue.removeJob.mockRejectedValueOnce(new Error('redis down'));
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
    });

    it('still serves the request, and still dequeues, if a job.ended listener throws', async () => {
      const { service, queue, events } = makeDeps({
        staleJobs: [{ id: 'old_1' }, { id: 'old_2' }],
      });
      events.emit.mockImplementationOnce(() => {
        throw new Error('listener blew up');
      });
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(events.emit).toHaveBeenCalledTimes(2);
      expect(queue.removeJob).toHaveBeenCalledTimes(2);
    });

    it('does not announce a job whose enqueue failed (the caller already saw that error)', async () => {
      const { service, queue, events } = makeDeps();
      queue.enqueue.mockRejectedValueOnce(new Error('redis down'));
      await expect(service.request(USER, REQUEST, 't')).rejects.toThrow('redis down');
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('429s JOB_QUEUE_LIMIT at the per-user cap, counting only OTHER outfits', async () => {
      const { service, prisma, queue } = makeDeps({ activeCount: TRY_ON_MAX_ACTIVE_PER_USER });
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        JobQueueLimitException,
      );
      expect(prisma.processingJob.count).toHaveBeenCalledWith({
        where: {
          userId: USER,
          type: 'avatar:render-try-on',
          status: { in: ['QUEUED', 'PROCESSING'] },
          entityId: { not: 'o_1' },
        },
      });
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('counts the quota and creates the job in ONE Serializable transaction (no check-then-insert race)', async () => {
      const { service, transaction, prisma } = makeDeps();
      await service.request(USER, REQUEST, 't');
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(transaction.mock.calls[0]?.[1]).toEqual({ isolationLevel: 'Serializable' });
      const txOrder = transaction.mock.invocationCallOrder[0] ?? 0;
      expect(txOrder).toBeLessThan(prisma.processingJob.count.mock.invocationCallOrder[0] ?? 0);
      expect(txOrder).toBeLessThan(prisma.processingJob.create.mock.invocationCallOrder[0] ?? 0);
    });

    it('retries a serialization failure and then succeeds', async () => {
      const { service, transaction } = makeDeps();
      const conflict = new Prisma.PrismaClientKnownRequestError('conflict', {
        code: 'P2034',
        clientVersion: 'test',
      });
      transaction.mockRejectedValueOnce(conflict);
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('also retries the driver-adapter form of a serialization failure (raised at commit)', async () => {
      const { service, transaction } = makeDeps();
      const conflict = Object.assign(new Error('write conflict'), {
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict', originalCode: '40001' },
      });
      transaction.mockRejectedValueOnce(conflict);
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('pauses for a bounded, growing interval between retries', async () => {
      const { service, transaction } = makeDeps();
      const conflict = Object.assign(new Error('write conflict'), {
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict' },
      });
      transaction.mockRejectedValueOnce(conflict).mockRejectedValueOnce(conflict);
      const delays: number[] = [];
      const realSetTimeout = globalThis.setTimeout;
      const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
        fn: () => void,
        ms?: number,
      ) => {
        delays.push(ms ?? 0);
        return realSetTimeout(fn, 0);
      }) as typeof setTimeout);
      try {
        await service.request(USER, REQUEST, 't');
      } finally {
        spy.mockRestore();
      }
      expect(delays).toHaveLength(2);
      expect(delays[0]).toBeLessThanOrEqual(TRY_ON_CLAIM_BACKOFF_MS * 1);
      expect(delays[1]).toBeLessThanOrEqual(TRY_ON_CLAIM_BACKOFF_MS * 2);
    });

    it('counts the quota and creates the job in ONE Serializable transaction (no check-then-insert race)', async () => {
      const { service, transaction, prisma } = makeDeps();
      await service.request(USER, REQUEST, 't');
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(transaction.mock.calls[0]?.[1]).toEqual({ isolationLevel: 'Serializable' });
      const txOrder = transaction.mock.invocationCallOrder[0] ?? 0;
      expect(txOrder).toBeLessThan(prisma.processingJob.count.mock.invocationCallOrder[0] ?? 0);
      expect(txOrder).toBeLessThan(prisma.processingJob.create.mock.invocationCallOrder[0] ?? 0);
    });

    it('retries a serialization failure and then succeeds', async () => {
      const { service, transaction } = makeDeps();
      const conflict = new Prisma.PrismaClientKnownRequestError('conflict', {
        code: 'P2034',
        clientVersion: 'test',
      });
      transaction.mockRejectedValueOnce(conflict);
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('also retries the driver-adapter form of a serialization failure (raised at commit)', async () => {
      const { service, transaction } = makeDeps();
      const conflict = Object.assign(new Error('write conflict'), {
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict', originalCode: '40001' },
      });
      transaction.mockRejectedValueOnce(conflict);
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
      expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('pauses for a bounded, growing interval between retries', async () => {
      const { service, transaction } = makeDeps();
      const conflict = Object.assign(new Error('write conflict'), {
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict' },
      });
      transaction.mockRejectedValueOnce(conflict).mockRejectedValueOnce(conflict);
      const delays: number[] = [];
      const realSetTimeout = globalThis.setTimeout;
      const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
        fn: () => void,
        ms?: number,
      ) => {
        delays.push(ms ?? 0);
        return realSetTimeout(fn, 0);
      }) as typeof setTimeout);
      try {
        await service.request(USER, REQUEST, 't');
      } finally {
        spy.mockRestore();
      }
      expect(delays).toHaveLength(2);
      expect(delays[0]).toBeLessThanOrEqual(TRY_ON_CLAIM_BACKOFF_MS * 1);
      expect(delays[1]).toBeLessThanOrEqual(TRY_ON_CLAIM_BACKOFF_MS * 2);
    });

    it('gives up with a retryable 503 (not a quota error) after persistent serialization failures and enqueues nothing', async () => {
      const { service, transaction, queue } = makeDeps();
      transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('conflict', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      );
      await expect(service.request(USER, REQUEST, 't')).rejects.toBeInstanceOf(
        ConcurrentRequestsException,
      );
      expect(transaction).toHaveBeenCalledTimes(TRY_ON_CLAIM_ATTEMPTS);
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('allows a request just under the cap', async () => {
      const { service } = makeDeps({ activeCount: TRY_ON_MAX_ACTIVE_PER_USER - 1 });
      expect((await service.request(USER, REQUEST, 't')).kind).toBe('queued');
    });
  });
});
