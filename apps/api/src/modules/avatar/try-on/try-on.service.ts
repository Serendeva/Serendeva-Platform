import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type AvatarRenderTryOnData,
  type AvatarTryOnRequest,
  type TryOnQueuedResponse,
  type TryOnRenderResponse,
} from '@serendeva/types';
import { ConcurrentRequestsException } from '../../../common/exceptions/concurrent-requests.exception';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { JobQueueLimitException } from '../../../common/exceptions/job-queue-limit.exception';
import { isSerializationFailure } from '../../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { OutfitNotFoundException } from '../../outfit/exceptions/outfit.exceptions';
import {
  TRY_ON_CLAIM_ATTEMPTS,
  TRY_ON_CLAIM_BACKOFF_MS,
  TRY_ON_ESTIMATED_SECONDS,
  TRY_ON_MAX_ACTIVE_PER_USER,
  TRY_ON_STALE_PROCESSING_MS,
  TRY_ON_STALE_QUEUED_MS,
} from '../avatar.config';
import { AvatarNotFoundException } from '../exceptions/avatar.exceptions';
import {
  AvatarNotReadyException,
  OutfitNotReadyException,
  TryOnUnavailableException,
} from '../exceptions/try-on.exceptions';
import { buildTryOnInput, type TryOnOutfitItemSource } from './try-on-input';

const ACTIVE_STATUSES = ['QUEUED', 'PROCESSING'] as const;
const JOB_TYPE = JOB_TYPES.AVATAR_RENDER_TRY_ON;

const ASSET_SELECT = { select: { meshKey: true, textureKey: true, updatedAt: true } } as const;

const OUTFIT_SELECT = {
  id: true,
  items: {
    // Deterministic order: the content hash and the worker payload both depend on it.
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      category: true,
      garmentId: true,
      catalogItemId: true,
      garment: {
        select: {
          userId: true,
          status: true,
          processedImageKey: true,
          processedAt: true,
          asset3D: ASSET_SELECT,
        },
      },
      catalogItem: { select: { isActive: true, asset3D: ASSET_SELECT } },
    },
  },
} satisfies Prisma.OutfitSelect;

interface ReadyAvatar {
  readonly id: string;
  readonly meshKey: string;
  readonly processedAt: Date | null;
}

interface CachedRender {
  readonly avatarId: string;
  readonly outfitId: string;
  readonly contentHash: string;
  readonly previewKey: string;
  readonly sceneKey: string | null;
  readonly thumbnailKey: string | null;
}

export type TryOnResult =
  | { readonly kind: 'cached'; readonly body: TryOnRenderResponse }
  | { readonly kind: 'queued'; readonly body: TryOnQueuedResponse };

/**
 * `POST /avatar/try-on`: serve a provably fresh cached render, or enqueue `avatar:render-try-on`.
 * The result is persisted later by `AvatarTryOnResultHandler`.
 */
@Injectable()
export class TryOnService {
  private readonly logger = new Logger(TryOnService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
  ) {}

  async request(
    userId: string,
    request: AvatarTryOnRequest,
    traceId: string,
  ): Promise<TryOnResult> {
    // First, before any lookup: with try-on off every account gets the same answer, and nothing is made.
    if (!this.config.get<boolean>('tryOn.enabled')) throw new TryOnUnavailableException();

    const avatar = await this.loadReadyAvatar(userId);
    const outfit = await this.loadOutfit(userId, request.outfitId);

    const { data, contentHash } = buildTryOnInput({
      userId,
      avatar,
      outfit,
      options: { output: request.output, pose: request.pose },
    });
    if (data.items.length === 0) throw new OutfitNotReadyException();

    const cached = await this.findFreshRender(userId, outfit.id, avatar.id, contentHash, request);
    if (cached) return { kind: 'cached', body: await this.toRenderResponse(cached) };

    await this.failStaleJobs(userId);
    const jobId = await this.claimJob(userId, outfit.id, traceId, data, contentHash);

    // Look once more, now that the slot is claimed. The first look can miss a render that is being
    // written at that very moment: the job making it is still "active" for as long as its result
    // transaction is open, and the claim above waits for that transaction (the unique index on active
    // jobs), then goes ahead because the job has just ended. The claim's own snapshot is older than that
    // commit, so only a fresh read sees the render. Without this, a request that lands as a render
    // finishes would queue the same render a second time.
    const finishedMeanwhile = await this.findFreshRender(
      userId,
      outfit.id,
      avatar.id,
      contentHash,
      request,
    );
    if (finishedMeanwhile) {
      await this.releaseClaim(jobId);
      return { kind: 'cached', body: await this.toRenderResponse(finishedMeanwhile) };
    }

    await this.enqueueOrFail(userId, jobId, traceId, data);

    return {
      kind: 'queued',
      body: { jobId, status: 'QUEUED', estimatedSeconds: TRY_ON_ESTIMATED_SECONDS },
    };
  }

  private async loadReadyAvatar(userId: string): Promise<ReadyAvatar> {
    const avatar = await this.prisma.avatar.findUnique({
      where: { userId },
      select: { id: true, status: true, meshKey: true, processedAt: true },
    });
    if (!avatar) throw new AvatarNotFoundException();
    if (avatar.status !== 'READY') throw new AvatarNotReadyException(avatar.status);
    if (!avatar.meshKey) throw new AvatarNotReadyException(null);
    return { id: avatar.id, meshKey: avatar.meshKey, processedAt: avatar.processedAt };
  }

  private async loadOutfit(
    userId: string,
    outfitId: string,
  ): Promise<{ id: string; items: TryOnOutfitItemSource[] }> {
    const outfit = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: OUTFIT_SELECT,
    });
    if (!outfit) throw new OutfitNotFoundException();
    return outfit;
  }

  /** One row per option set; reusable only for the same avatar version and outfit content. */
  private async findFreshRender(
    userId: string,
    outfitId: string,
    avatarId: string,
    contentHash: string,
    options: Pick<AvatarTryOnRequest, 'output' | 'pose'>,
  ): Promise<CachedRender | null> {
    const { output, pose } = options;
    const render = await this.prisma.tryOnRender.findUnique({
      where: { userId_outfitId_output_pose: { userId, outfitId, output, pose } },
      select: {
        avatarId: true,
        outfitId: true,
        contentHash: true,
        previewKey: true,
        sceneKey: true,
        thumbnailKey: true,
      },
    });
    return render && render.avatarId === avatarId && render.contentHash === contentHash
      ? render
      : null;
  }

  private async toRenderResponse(render: CachedRender): Promise<TryOnRenderResponse> {
    const sign = (key: string | null): Promise<string | null> =>
      key ? this.storage.getSignedUrl(key) : Promise.resolve(null);
    const [previewUrl, sceneUrl, thumbnailUrl] = await Promise.all([
      this.storage.getSignedUrl(render.previewKey),
      sign(render.sceneKey),
      sign(render.thumbnailKey),
    ]);
    return {
      avatarId: render.avatarId,
      outfitId: render.outfitId,
      previewUrl,
      sceneUrl,
      thumbnailUrl,
      cached: true,
    };
  }

  /**
   * A lost job must not keep holding quota or its outfit's single active slot. Sweeps the user's
   * overdue try-on jobs across ALL outfits (a job on another, or since-deleted, outfit would
   * otherwise count against the cap forever), fails them, tells their owner, and drops them from
   * the queue so the worker does not render work nobody is waiting for.
   *
   * One conditional UPDATE both decides and reports: the overdue predicate is evaluated by the
   * database at write time, so a job that started or finished meanwhile is not touched, and the
   * rows returned are exactly the ones THIS call failed. That makes the announcement exactly-once
   * per reaped job, even when two sweeps overlap (the second matches nothing).
   */
  private async failStaleJobs(userId: string): Promise<void> {
    const reaped = await this.prisma.processingJob.updateManyAndReturn({
      where: { userId, type: JOB_TYPE, ...this.overdueCondition() },
      data: {
        status: 'FAILED',
        errorCode: 'TIMED_OUT',
        errorMessage: 'No result received before the job timed out.',
        completedAt: new Date(),
      },
      select: { id: true },
    });
    if (reaped.length === 0) return;

    for (const { id } of reaped) this.announceJobEnded(id, userId);
    await Promise.allSettled(reaped.map(({ id }) => this.queue.removeJob(QUEUE_NAMES.AVATAR, id)));
  }

  /** Best effort: a throwing listener must not block the user's new render request. */
  private announceJobEnded(jobId: string, userId: string): void {
    const event: JobEndedEvent = { jobId, userId };
    try {
      this.events.emit(JOB_ENDED_EVENT, event);
    } catch (err) {
      this.logger.error(`A "${JOB_ENDED_EVENT}" listener failed for job ${jobId}: ${String(err)}`);
    }
  }

  /** "Presumed lost": running too long, or never observed starting and queued far too long. */
  private overdueCondition(): Pick<Prisma.ProcessingJobWhereInput, 'OR'> {
    const now = Date.now();
    const processingCutoff = new Date(now - TRY_ON_STALE_PROCESSING_MS);
    const queuedCutoff = new Date(now - TRY_ON_STALE_QUEUED_MS);
    return {
      OR: [
        // running too long, counted from the BullMQ `active` event
        { status: 'PROCESSING', startedAt: { lt: processingCutoff } },
        // never observed starting (event missed): fall back to a generous queue-age bound
        { status: 'PROCESSING', startedAt: null, queuedAt: { lt: queuedCutoff } },
        // waiting far longer than any healthy backlog
        { status: 'QUEUED', queuedAt: { lt: queuedCutoff } },
      ],
    };
  }

  /**
   * Quota check + job insert as one Serializable transaction, so concurrent requests for different
   * outfits cannot both pass the count and overshoot the cap. Postgres aborts one side with a
   * serialization failure; it is retried after a short jittered pause, and on persistent contention the caller is told
   * to retry shortly (503) rather than being let through.
   */
  private async claimJob(
    userId: string,
    outfitId: string,
    traceId: string,
    data: AvatarRenderTryOnData,
    contentHash: string,
  ): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            await this.assertUnderQuota(tx, userId, outfitId);
            return this.createJob(tx, userId, outfitId, traceId, data, contentHash);
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (err) {
        if (!isSerializationFailure(err)) throw err;
        if (attempt >= TRY_ON_CLAIM_ATTEMPTS) throw new ConcurrentRequestsException();
        await sleep(Math.random() * TRY_ON_CLAIM_BACKOFF_MS * attempt);
      }
    }
  }

  /** Counts OTHER outfits only, so a duplicate request for this outfit still reports JOB_ALREADY_ACTIVE. */
  private async assertUnderQuota(
    db: Prisma.TransactionClient,
    userId: string,
    outfitId: string,
  ): Promise<void> {
    const active = await db.processingJob.count({
      where: {
        userId,
        type: JOB_TYPE,
        status: { in: [...ACTIVE_STATUSES] },
        entityId: { not: outfitId },
      },
    });
    if (active >= TRY_ON_MAX_ACTIVE_PER_USER) throw new JobQueueLimitException();
  }

  /** The partial unique index on active try-on jobs makes "one in flight per outfit" atomic. */
  private async createJob(
    db: Prisma.TransactionClient,
    userId: string,
    outfitId: string,
    traceId: string,
    data: AvatarRenderTryOnData,
    contentHash: string,
  ): Promise<string> {
    try {
      const job = await db.processingJob.create({
        data: {
          type: JOB_TYPE,
          status: 'QUEUED',
          contractVersion: CONTRACT_VERSION,
          traceId,
          payload: data as unknown as Prisma.InputJsonValue,
          inputHash: contentHash,
          userId,
          entityType: 'outfit',
          entityId: outfitId,
        },
        select: { id: true },
      });
      return job.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new JobAlreadyActiveException();
      }
      throw err;
    }
  }

  /**
   * Gives back a slot that turned out not to be needed. Nothing has been queued for it yet, so the row
   * can simply go; if it cannot be deleted it is failed instead, which frees the outfit's one active slot too.
   */
  private async releaseClaim(jobId: string): Promise<void> {
    try {
      await this.prisma.processingJob.deleteMany({ where: { id: jobId, status: 'QUEUED' } });
    } catch (err) {
      this.logger.error(`Could not delete unneeded try-on job ${jobId}: ${String(err)}`);
      await this.markFailed(jobId, 'ATTEMPT_ABORTED', 'The render was already available.');
    }
  }

  private async enqueueOrFail(
    userId: string,
    jobId: string,
    traceId: string,
    data: AvatarRenderTryOnData,
  ): Promise<void> {
    try {
      await this.queue.enqueue(QUEUE_NAMES.AVATAR, JOB_TYPE, jobId, traceId, userId, data);
    } catch (err) {
      await this.markEnqueueFailed(jobId);
      throw err;
    }
  }

  private async markEnqueueFailed(jobId: string): Promise<void> {
    await this.markFailed(jobId, 'ENQUEUE_FAILED', 'Could not hand the job to the queue.');
  }

  /** Best effort: the caller already has what it needs, and the stale-job sweep frees the slot later. */
  private async markFailed(jobId: string, errorCode: string, errorMessage: string): Promise<void> {
    try {
      await this.prisma.processingJob.updateMany({
        where: { id: jobId, status: { in: [...ACTIVE_STATUSES] } },
        data: { status: 'FAILED', errorCode, errorMessage, completedAt: new Date() },
      });
    } catch (cleanupErr) {
      this.logger.error(`Could not mark try-on job ${jobId} failed (${errorCode})`, cleanupErr);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
