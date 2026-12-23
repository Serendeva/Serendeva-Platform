import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JOB_TYPES, WS_EVENTS, type JobResponse } from '@serendeva/types';
import { DAILY_ENTITY_ID } from '../../outfit/recommendation/recommendation.constants';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { JobsService } from '../../jobs/jobs.service';
import { PushNotifierService } from '../push/push-notifier.service';
import { RealtimeAuthService } from './realtime-auth.service';
import { RealtimeEmitterService } from './realtime-emitter.service';

const UNKNOWN_FAILURE = { code: 'UNKNOWN', message: 'Processing failed. Please try again.' };

/**
 * Turns the internal `job.ended` event into the `job:completed` / `job:failed` push. The payload is
 * the owner's own client-safe job view (what `GET /jobs/:id` returns), never the stored result.
 */
@Injectable()
export class JobEventsListener {
  private readonly logger = new Logger(JobEventsListener.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly emitter: RealtimeEmitterService,
    private readonly pushes: PushNotifierService,
    private readonly auth: RealtimeAuthService,
  ) {}

  @OnEvent(JOB_ENDED_EVENT)
  async onJobEnded({ jobId, userId }: JobEndedEvent): Promise<void> {
    try {
      // An account switched off since its socket connected (a suspension run from the command line
      // reaches no socket) gets nothing: not over a socket still open, not as a push (#310).
      await this.auth.assertActive(userId);
      const job = await this.jobs.get(userId, jobId);
      if (job.status === 'COMPLETED') {
        this.emitter.emitToUser(userId, WS_EVENTS.JOB_COMPLETED, {
          jobId: job.id,
          type: job.type,
          entityId: job.entityId,
          result: job.result,
        });
        await this.announceSuggestions(userId, job);
        await this.pushes.jobEnded(userId, job);
      } else if (job.status === 'FAILED') {
        this.emitter.emitToUser(userId, WS_EVENTS.JOB_FAILED, {
          jobId: job.id,
          type: job.type,
          entityId: job.entityId,
          error: job.error ?? UNKNOWN_FAILURE,
        });
        await this.pushes.jobEnded(userId, job);
      }
    } catch (err) {
      // Owner switched off, not found (deleted/not owned) or a transient failure: nothing to push,
      // nothing to break.
      this.logger.warn(`Could not announce job ${jobId}: ${String(err)}`);
    }
  }

  /** A finished recommendation run that produced outfits also tells the user they are ready. */
  private async announceSuggestions(userId: string, job: JobResponse): Promise<void> {
    if (job.type !== JOB_TYPES.OUTFIT_RECOMMEND) return;
    const ids = job.result?.outfitIds;
    if (!Array.isArray(ids) || ids.length === 0) return;
    const requestType = job.entityId === DAILY_ENTITY_ID ? 'DAILY' : 'EVENT';
    this.emitter.emitToUser(userId, WS_EVENTS.OUTFIT_SUGGESTED, {
      outfitIds: [...ids],
      requestType,
    });
    // The push says "Today's outfits are ready"; an event's set is announced over the socket only.
    if (requestType === 'DAILY') await this.pushes.suggestionsReady(userId);
  }
}
