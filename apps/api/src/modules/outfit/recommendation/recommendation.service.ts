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
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { QueueService } from '../../../infrastructure/queue/queue.service';
import { CalendarEventNotFoundException } from '../../calendar/exceptions/calendar.exceptions';
import { RecommendationQuotaExceededException } from '../exceptions/outfit.exceptions';
import { localDate } from '../integrations/local-time';
import { WeatherClient } from '../integrations/weather.client';
import { OutfitViewService } from '../outfit-view.service';
import { OUTFIT_SELECT } from '../outfit.service';
import {
  DAILY_ENTITY_ID,
  DAILY_RUN_QUOTA,
  STALE_RUN_MS,
  SUGGESTION_ENTITY_TYPE,
  utcDayStart,
} from './recommendation.constants';
import {
  dailyContext,
  RecommendationInputService,
  type RecommendationContext,
} from './recommendation-input.service';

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

/** The calendar event fields a run needs (read from the shared table, as `schedule` does). */
const EVENT_SELECT = {
  id: true,
  startAt: true,
  updatedAt: true,
  timezone: true,
  latitude: true,
  longitude: true,
  occasion: true,
} as const;
type EventRow = Prisma.CalendarEventGetPayload<{ select: typeof EVENT_SELECT }>;

/** What tells one kind of run (the daily one, or one calendar event's) from another. */
interface RunScope {
  /** `ProcessingJob.entityId`: `DAILY`, or the calendar event's id. */
  readonly entityId: string;
  /** The finished run that may answer now, or null for a miss. */
  readonly findCached: () => Promise<CachedRun | null>;
  /** What the worker is asked about; called only once a run will really be queued. */
  readonly buildContext: () => Promise<RecommendationContext>;
}

/**
 * Outfit suggestions for one user, for the day or for one calendar event: serve the finished run,
 * reuse a run in flight, or start one. Cheap checks first (empty closet, lost runs, cache, active run,
 * quota), the expensive snapshot (and the weather call) only when a run will really be queued.
 *
 * A user has one active run at a time, whatever it is for (the unique index is per user), so asking
 * for a different thing while a run is active is refused with `JOB_ALREADY_ACTIVE`.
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
    private readonly weather: WeatherClient,
  ) {}

  async getDaily(
    userId: string,
    options: { refresh: boolean },
    traceId: string,
    now: Date = new Date(),
  ): Promise<DailySuggestionsResult> {
    return this.suggest(
      userId,
      {
        entityId: DAILY_ENTITY_ID,
        findCached: () => this.todaysRun(userId, now),
        buildContext: async () => dailyContext(now),
      },
      options,
      traceId,
      now,
    );
  }

  /**
   * Suggestions for one of the caller's calendar events. A finished set is kept for the event until
   * the event is edited, the preferences change, or `refresh` asks for a new one.
   */
  async getForEvent(
    userId: string,
    calendarEventId: string,
    options: { refresh: boolean },
    traceId: string,
    now: Date = new Date(),
  ): Promise<DailySuggestionsResult> {
    const event = await this.prisma.calendarEvent.findFirst({
      where: { id: calendarEventId, userId },
      select: EVENT_SELECT,
    });
    if (!event) throw new CalendarEventNotFoundException();

    return this.suggest(
      userId,
      {
        entityId: event.id,
        findCached: () => this.eventRun(userId, event),
        buildContext: () => this.eventContext(event),
      },
      options,
      traceId,
      now,
    );
  }

  private async suggest(
    userId: string,
    scope: RunScope,
    options: { refresh: boolean },
    traceId: string,
    now: Date,
  ): Promise<DailySuggestionsResult> {
    const readyGarments = await this.prisma.garment.count({ where: { userId, status: 'READY' } });
    if (readyGarments === 0) return { kind: 'ready', outfits: [] };

    await this.failStaleRuns(userId, now);

    // A finished run answers only while the user's preferences are still the ones it was built from.
    const cached = options.refresh ? null : await scope.findCached();
    if (cached?.isCurrent) return { kind: 'ready', outfits: await cached.loadOutfits() };

    const active = await this.activeRun(userId);
    if (active) {
      if (active.entityId === scope.entityId) return { kind: 'queued', jobId: active.id };
      throw new JobAlreadyActiveException();
    }

    try {
      await this.assertQuota(userId, now);
    } catch (err) {
      // Out of runs: an out-of-date set beats an error for a user who only changed a preference.
      if (cached && err instanceof RecommendationQuotaExceededException) {
        return { kind: 'ready', outfits: await cached.loadOutfits() };
      }
      throw err;
    }

    const context = await scope.buildContext();
    const { data, garmentCount } = await this.input.build(userId, now, context);
    if (garmentCount === 0) return { kind: 'ready', outfits: [] };
    return { kind: 'queued', jobId: await this.startRun(userId, traceId, data, scope.entityId) };
  }

  /** The event's date, occasion and, when it has a place, the forecast for its start. */
  private async eventContext(event: EventRow): Promise<RecommendationContext> {
    const weather =
      event.latitude !== null && event.longitude !== null
        ? await this.weather.forecastAt({
            latitude: event.latitude,
            longitude: event.longitude,
            at: event.startAt,
            timeZone: event.timezone,
          })
        : null;
    return {
      requestType: 'EVENT',
      date: localDate(event.startAt, event.timezone),
      occasion: event.occasion,
      calendarEventId: event.id,
      weather,
    };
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
    return run ? this.toCachedRun(userId, run, true) : null;
  }

  /** The event's latest finished run; out of date once the event was edited after the run was queued. */
  private async eventRun(userId: string, event: EventRow): Promise<CachedRun | null> {
    const run = await this.prisma.processingJob.findFirst({
      where: { userId, type: JOB_TYPE, entityId: event.id, status: 'COMPLETED' },
      orderBy: { completedAt: 'desc' },
      select: { result: true, payload: true, queuedAt: true },
    });
    return run ? this.toCachedRun(userId, run, run.queuedAt >= event.updatedAt) : null;
  }

  private async toCachedRun(
    userId: string,
    run: { result: unknown; payload: unknown },
    isInputCurrent: boolean,
  ): Promise<CachedRun | null> {
    const stored = storedRunSchema.safeParse(run.result);
    if (!stored.success) return null;

    const isCurrent = isInputCurrent && (await this.hasCurrentPreferences(userId, run.payload));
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

  private async activeRun(userId: string): Promise<{ id: string; entityId: string | null } | null> {
    return this.prisma.processingJob.findFirst({
      where: { userId, type: JOB_TYPE, status: { in: [...ACTIVE_STATUSES] } },
      select: { id: true, entityId: true },
    });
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
    entityId: string,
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
          entityId,
        },
        select: { id: true },
      });
      jobId = job.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        // A concurrent request just started this user's run: share it when it is for the same thing.
        const winner = await this.activeRun(userId);
        if (winner?.entityId === entityId) return winner.id;
        if (winner) throw new JobAlreadyActiveException();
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
