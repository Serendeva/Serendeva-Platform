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
  parsePreferenceValues,
  type SnapshotPreferences,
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

/** The preferences a run was given: `payload.user.preferences` of the stored snapshot. */
const snapshotPreferencesSchema = z.object({
  user: z.object({ preferences: z.record(z.string(), z.unknown()) }),
});

/** Order matters (earlier styles may weigh more), so a reorder counts as a change. */
function preferencesKey(preferences: SnapshotPreferences): string {
  return JSON.stringify([preferences.preferredStyles ?? [], preferences.dislikedColors ?? []]);
}

interface CachedRun {
  /** Loaded on demand: a run that is out of date is usually replaced without ever reading them. */
  readonly loadOutfits: () => Promise<OutfitResponse[]>;
  /** Whether the run was built from the preferences the user has now. */
  readonly isCurrent: boolean;
}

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

    // A finished run answers only while the user's preferences are still the ones it was built from.
    const cached = options.refresh ? null : await this.todaysRun(userId, now);
    if (cached?.isCurrent) return { kind: 'ready', outfits: await cached.loadOutfits() };

    const active = await this.activeRun(userId);
    if (active) return { kind: 'queued', jobId: active };

    try {
      await this.assertQuota(userId, now);
    } catch (err) {
      // Out of runs: an out-of-date set beats an error for a user who only changed a preference.
      if (cached && err instanceof RecommendationQuotaExceededException) {
        return { kind: 'ready', outfits: await cached.loadOutfits() };
      }
      throw err;
    }

    const { data, garmentCount } = await this.input.build(userId, now);
    if (garmentCount === 0) return { kind: 'ready', outfits: [] };
    return { kind: 'queued', jobId: await this.startRun(userId, traceId, data) };
  }

  /** Today's finished run as outfits (an empty run is a valid answer), or null for a cache miss. */
  private async todaysRun(userId: string, now: Date): Promise<CachedRun | null> {
    const run = await this.prisma.processingJob.findFirst({
      where: {
        userId,
        type: JOB_TYPE,
        entityId: DAILY_ENTITY_ID,
        status: 'COMPLETED',
        completedAt: { gte: utcDayStart(now) },
      },
      orderBy: { completedAt: 'desc' },
      select: { result: true, payload: true },
    });
    const stored = storedRunSchema.safeParse(run?.result);
    if (!run || !stored.success) return null;

    const isCurrent = await this.hasCurrentPreferences(userId, run.payload);
    const { outfitIds } = stored.data;
    return {
      isCurrent,
      loadOutfits: async () => {
        if (outfitIds.length === 0) return [];
        const rows = await this.prisma.outfit.findMany({
          where: { userId, id: { in: outfitIds } },
          select: OUTFIT_SELECT,
        });
        rows.sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
        return this.view.toResponses(rows);
      },
    };
  }

  /**
   * The cache is keyed by day, not by input, so it must notice a changed preference itself: the run's
   * stored snapshot is compared with what the user has saved now, both read through the one shared
   * parser (a run from before preferences existed counts as "none").
   */
  private async hasCurrentPreferences(userId: string, payload: unknown): Promise<boolean> {
    const snapshot = snapshotPreferencesSchema.safeParse(payload);
    const used = parsePreferenceValues(snapshot.success ? snapshot.data.user.preferences : {});
    const current = await this.input.loadPreferences(userId);
    return preferencesKey(used) === preferencesKey(current);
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
