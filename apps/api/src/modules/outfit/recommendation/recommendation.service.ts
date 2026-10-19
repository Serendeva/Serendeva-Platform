import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type OutfitRecommendData,
  type OutfitResponse,
} from '@serendeva/types';
import { z } from 'zod';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { RecommendationQuotaExceededException } from '../exceptions/outfit.exceptions';
import { OutfitViewService } from '../outfit-view.service';
import { OUTFIT_SELECT } from '../outfit.service';
import {
  DAILY_ENTITY_ID,
  DAILY_RUN_QUOTA,
  STALE_RUN_MS,
  SUGGESTION_ENTITY_TYPE,
  utcDayStart,
} from './recommendation.constants';
import { RecommendationInputService } from './recommendation-input.service';

const JOB_TYPE = JOB_TYPES.OUTFIT_RECOMMEND;
const ACTIVE_STATUSES = ['QUEUED', 'PROCESSING'] as const;

/** What the result handler stores on a finished run (`{ outfitIds, modelVersion }`). */
const storedRunSchema = z.object({ outfitIds: z.array(z.string()) });

export type DailySuggestionsResult =
  | { readonly kind: 'ready'; readonly outfits: OutfitResponse[] }
  | { readonly kind: 'queued'; readonly jobId: string };

/**
 * Daily outfit suggestions for one user: serve today's finished run, reuse a run in flight, or start
 * one. Cheap checks first (empty closet, lost runs, cache, active run, quota), the expensive
 * snapshot only when a run will really be queued.
 */
@Injectable()
export class RecommendationService {
  private readonly logger = new Logger(RecommendationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly events: EventEmitter2,
    private readonly input: RecommendationInputService,
    private readonly view: OutfitViewService,
  ) {}

  async getDaily(
    userId: string,
    options: { refresh: boolean },
    traceId: string,
    now: Date = new Date(),
  ): Promise<DailySuggestionsResult> {
    const readyGarments = await this.prisma.garment.count({ where: { userId, status: 'READY' } });
    if (readyGarments === 0) return { kind: 'ready', outfits: [] };

    await this.failStaleRuns(userId, now);

    if (!options.refresh) {
      const cached = await this.todaysOutfits(userId, now);
      if (cached) return { kind: 'ready', outfits: cached };
    }

    const active = await this.activeRun(userId);
    if (active) return { kind: 'queued', jobId: active };

    await this.assertQuota(userId, now);

    const { data, garmentCount } = await this.input.build(userId, now);
    if (garmentCount === 0) return { kind: 'ready', outfits: [] };
    return { kind: 'queued', jobId: await this.startRun(userId, traceId, data) };
  }

  /** Today's finished run as outfits (an empty run is a valid answer), or null for a cache miss. */
  private async todaysOutfits(userId: string, now: Date): Promise<OutfitResponse[] | null> {
    const run = await this.prisma.processingJob.findFirst({
      where: {
        userId,
        type: JOB_TYPE,
        entityId: DAILY_ENTITY_ID,
        status: 'COMPLETED',
        completedAt: { gte: utcDayStart(now) },
      },
      orderBy: { completedAt: 'desc' },
      select: { result: true },
    });
    const stored = storedRunSchema.safeParse(run?.result);
    if (!run || !stored.success) return null;
    if (stored.data.outfitIds.length === 0) return [];

    const rows = await this.prisma.outfit.findMany({
      where: { userId, id: { in: stored.data.outfitIds } },
      select: OUTFIT_SELECT,
    });
    rows.sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
    return this.view.toResponses(rows);
  }

  private async activeRun(userId: string): Promise<string | null> {
    const run = await this.prisma.processingJob.findFirst({
      where: { userId, type: JOB_TYPE, status: { in: [...ACTIVE_STATUSES] } },
      select: { id: true },
    });
    return run?.id ?? null;
  }

  /** Runs that never reached the worker (ENQUEUE_FAILED) cost nothing; failed and empty runs do. */
  private async assertQuota(userId: string, now: Date): Promise<void> {
    const runs = await this.prisma.processingJob.count({
      where: {
        userId,
        type: JOB_TYPE,
        queuedAt: { gte: utcDayStart(now) },
        OR: [{ errorCode: null }, { errorCode: { not: 'ENQUEUE_FAILED' } }],
      },
    });
    if (runs >= DAILY_RUN_QUOTA) throw new RecommendationQuotaExceededException();
  }

  /**
   * Stores the job BEFORE queueing it (the unique index on active runs makes "one at a time" atomic),
   * then queues the same snapshot under the job id.
   */
  private async startRun(
    userId: string,
    traceId: string,
    data: OutfitRecommendData,
  ): Promise<string> {
    let jobId: string;
    try {
      const job = await this.prisma.processingJob.create({
        data: {
          type: JOB_TYPE,
          status: 'QUEUED',
          contractVersion: CONTRACT_VERSION,
          traceId,
          payload: data as unknown as Prisma.InputJsonValue,
          inputHash: createHash('sha256').update(JSON.stringify(data)).digest('hex'),
          userId,
          entityType: SUGGESTION_ENTITY_TYPE,
          entityId: DAILY_ENTITY_ID,
        },
        select: { id: true },
      });
      jobId = job.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        // A concurrent request just started this user's run: share it.
        const winner = await this.activeRun(userId);
        if (winner) return winner;
      }
      throw err;
    }

    try {
      await this.queue.enqueue(QUEUE_NAMES.OUTFIT, JOB_TYPE, jobId, traceId, userId, data);
    } catch (err) {
      await this.markEnqueueFailed(jobId);
      throw err;
    }
    return jobId;
  }

  private async markEnqueueFailed(jobId: string): Promise<void> {
    try {
      await this.prisma.processingJob.updateMany({
        where: { id: jobId, status: { in: [...ACTIVE_STATUSES] } },
        data: {
          status: 'FAILED',
          errorCode: 'ENQUEUE_FAILED',
          errorMessage: 'The job could not be queued.',
          completedAt: new Date(),
        },
      });
    } catch (err) {
      // The caller still gets the original enqueue error; the stale-run sweep frees the slot later.
      this.logger.error(
        `Could not mark outfit run ${jobId} failed after an enqueue error: ${String(err)}`,
      );
    }
  }

  /**
   * A lost run must not lock the user out (only one may be active). One conditional UPDATE decides
   * and reports, so only runs THIS call failed are announced, once each (same approach as the
   * try-on reaper).
   */
  private async failStaleRuns(userId: string, now: Date): Promise<void> {
    const reaped = await this.prisma.processingJob.updateManyAndReturn({
      where: {
        userId,
        type: JOB_TYPE,
        status: { in: [...ACTIVE_STATUSES] },
        queuedAt: { lt: new Date(now.getTime() - STALE_RUN_MS) },
      },
      data: {
        status: 'FAILED',
        errorCode: 'TIMED_OUT',
        errorMessage: 'No result received before the job timed out.',
        completedAt: new Date(),
      },
      select: { id: true },
    });
    if (reaped.length === 0) return;

    for (const { id } of reaped) {
      const event: JobEndedEvent = { jobId: id, userId };
      try {
        this.events.emit(JOB_ENDED_EVENT, event);
      } catch (err) {
        this.logger.error(`A "${JOB_ENDED_EVENT}" listener failed for job ${id}: ${String(err)}`);
      }
    }
    await Promise.allSettled(reaped.map(({ id }) => this.queue.removeJob(QUEUE_NAMES.OUTFIT, id)));
  }
}
