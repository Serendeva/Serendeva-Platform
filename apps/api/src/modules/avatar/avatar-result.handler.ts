import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { avatarGenerateResultSchema, JOB_TYPES } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import { settleFailedAttempt } from './avatar-attempt';
import type { JobResultHandler } from '../../infrastructure/queue/job-result-handler.interface';
import type { ResultAssets } from '../../infrastructure/queue/result-assets.service';
import { avatarFolder } from '../../infrastructure/storage/asset-folders';

@Injectable()
export class AvatarResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.AVATAR_GENERATE;
  private readonly logger = new Logger(AvatarResultHandler.name);

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  resultAssets(
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): ResultAssets {
    const result = avatarGenerateResultSchema.parse(rawResult);
    return { folder: avatarFolder(job), keys: [result.meshKey, result.thumbnailKey] };
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const avatarId = this.requireEntityId(job);
    const result = avatarGenerateResultSchema.parse(rawResult);

    // photosDeleted has no schema column to persist to (DATA_LIFECYCLE.md §1 -- no body-photo
    // reference may ever live on Avatar) -- it's the worker's deletion attestation, logged as
    // the audit trail rather than dropped silently.
    if (!result.photosDeleted) {
      this.logger.warn(`avatar:generate job ${job.id} did not attest photosDeleted`);
    }

    // updateMany, not update: the Avatar row may have been deleted mid-flight
    // (DELETE /avatar doesn't cancel an in-flight job -- Critical finding #2 in the
    // final review). update() on a nonexistent row throws Prisma's P2025, which would
    // roll back this whole $transaction -- including the ProcessingJob's terminal-state
    // transition -- causing every future delivery of the same result to hit the same
    // P2025 forever. updateMany matching zero rows is a harmless no-op.
    await tx.avatar.updateMany({
      where: { id: avatarId },
      data: {
        status: 'READY',
        meshKey: result.meshKey,
        thumbnailKey: result.thumbnailKey,
        polyCount: result.polyCount,
        fileSize: result.fileSizeBytes,
        processedAt: new Date(),
      },
    });

    return { entityId: avatarId };
  }

  async onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    const avatarId = this.requireEntityId(job);
    // A failed regeneration must not destroy the avatar the user already has: see settleFailedAttempt
    // (also the updateMany-not-update reasoning for a deleted avatar, as in onCompleted).
    await settleFailedAttempt(tx, { avatarId, message: error.message, jobId: job.id });
    return { entityId: avatarId };
  }

  // Mirrors GarmentResultHandler.requireEntityId -- an avatar:generate ProcessingJob row
  // always carries entityId (AvatarService.createOrRegenerate sets it at enqueue time); a
  // null here means a data-integrity bug upstream, not a case to silently tolerate.
  private requireEntityId(job: { id: string; entityId: string | null }): string {
    if (!job.entityId) {
      throw new Error(`ProcessingJob ${job.id} (avatar:generate) is missing entityId`);
    }
    return job.entityId;
  }
}
