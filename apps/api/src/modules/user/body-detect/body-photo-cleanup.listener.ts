import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT, type JobEndedEvent } from '../../../infrastructure/queue/job-ended.event';
import { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import { JOB_TYPES_WITH_BODY_PHOTOS, bodyPhotoFolder } from './body-detect.constants';

/**
 * Deletes a job's body photos the moment it ends, whatever the outcome (completed, failed, timed out,
 * cancelled) and whatever the worker claims in `photosDeleted`. It covers every job type that stages
 * body photos: a body scan (`body:measure`) and a photo avatar (`avatar:generate`; an avatar built from
 * measurements has an empty folder, and deleting an empty prefix is harmless). This is the API's own layer of the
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
        where: { id: jobId, userId, type: { in: [...JOB_TYPES_WITH_BODY_PHOTOS] } },
        select: { id: true },
      });
      if (!job) return; // a job type without body photos, or not this user's job
      await this.workerStorage.deletePrefix(bodyPhotoFolder(userId, jobId));
    } catch (err) {
      this.logger.error(`Could not delete the body photos of job ${jobId}: ${String(err)}`);
    }
  }
}
