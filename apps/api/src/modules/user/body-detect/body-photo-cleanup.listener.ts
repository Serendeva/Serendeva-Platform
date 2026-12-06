import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import { BODY_MEASURE_JOB_TYPE, bodyPhotoFolder } from './body-detect.constants';

/**
 * Deletes a scan's body photos the moment its job ends, whatever the outcome (completed, failed, timed
 * out, cancelled) and whatever the worker claims in `photosDeleted`. This is the API's own layer of the
 * three in DATA_LIFECYCLE.md §1: the worker deletes, the R2 lifecycle rule and the nightly sweep catch
 * what is left, and this shrinks the window in which a misbehaving worker could keep photos from a day
 * to seconds. Runs after the result transaction has committed, never inside it (R2 calls are slow).
 *
 * Best effort and safe to repeat: a failed delete is logged without keys, and the sweep retries it.
 */
@Injectable()
export class BodyPhotoCleanupListener {
  private readonly logger = new Logger(BodyPhotoCleanupListener.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workerStorage: WorkerStorageService,
  ) {}

  @OnEvent(JOB_ENDED_EVENT)
  async onJobEnded({ jobId, userId }: JobEndedEvent): Promise<void> {
    try {
      const job = await this.prisma.processingJob.findFirst({
        where: { id: jobId, userId, type: BODY_MEASURE_JOB_TYPE },
        select: { id: true },
      });
      if (!job) return; // another job type, or not this user's job
      await this.workerStorage.deletePrefix(bodyPhotoFolder(userId, jobId));
    } catch (err) {
      this.logger.error(`Could not delete the body photos of job ${jobId}: ${String(err)}`);
    }
  }
}
