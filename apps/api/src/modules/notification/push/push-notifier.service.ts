import { Injectable } from '@nestjs/common';
import {
  JOB_NOTIFICATION_COPY,
  OUTFIT_SUGGESTIONS_COPY,
  type JobOutcome,
  type JobResponse,
} from '@serendeva/types';
import { PushService } from './push.service';

/**
 * Decides which finished jobs become a push, and with what words. The words come from the table
 * the app's banner also uses; they never name a garment, because a lock screen is public.
 */
@Injectable()
export class PushNotifierService {
  constructor(private readonly push: PushService) {}

  async jobEnded(userId: string, job: JobResponse): Promise<void> {
    const outcome: JobOutcome | null =
      job.status === 'COMPLETED' ? 'completed' : job.status === 'FAILED' ? 'failed' : null;
    if (outcome === null) return;

    const copy = JOB_NOTIFICATION_COPY[job.type];
    if (!copy || !copy.pushOn.includes(outcome)) return;

    await this.push.sendToUser(userId, {
      ...copy[outcome],
      data: { type: copy.entity, targetId: job.entityId },
    });
  }

  /** A run that stored at least one outfit: tell the person, and tapping opens the Outfits tab. */
  async suggestionsReady(userId: string): Promise<void> {
    await this.push.sendToUser(userId, {
      title: OUTFIT_SUGGESTIONS_COPY.title,
      body: OUTFIT_SUGGESTIONS_COPY.body,
      data: { type: OUTFIT_SUGGESTIONS_COPY.entity, targetId: null },
    });
  }
}
