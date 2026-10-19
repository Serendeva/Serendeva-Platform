import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WS_EVENTS } from '@serendeva/types';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { JobsService } from '../../jobs/jobs.service';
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
  ) {}

  @OnEvent(JOB_ENDED_EVENT)
  async onJobEnded({ jobId, userId }: JobEndedEvent): Promise<void> {
    try {
      const job = await this.jobs.get(userId, jobId);
      if (job.status === 'COMPLETED') {
        this.emitter.emitToUser(userId, WS_EVENTS.JOB_COMPLETED, {
          jobId: job.id,
          type: job.type,
          entityId: job.entityId,
          result: job.result,
        });
      } else if (job.status === 'FAILED') {
        this.emitter.emitToUser(userId, WS_EVENTS.JOB_FAILED, {
          jobId: job.id,
          type: job.type,
          entityId: job.entityId,
          error: job.error ?? UNKNOWN_FAILURE,
        });
      }
    } catch (err) {
      // Not found (deleted/not owned) or a transient failure: nothing to push, nothing to break.
      this.logger.warn(`Could not announce job ${jobId}: ${String(err)}`);
    }
  }
}
