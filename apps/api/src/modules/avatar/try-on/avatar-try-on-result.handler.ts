import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import {
  avatarRenderTryOnDataSchema,
  avatarRenderTryOnResultSchema,
  JOB_TYPES,
  type AvatarRenderTryOnResult,
} from '@serendeva/types';
import { JobResultService } from '../../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../../infrastructure/queue/job-result-handler.interface';

type JobRef = { id: string; userId: string | null; entityId: string | null };

interface CacheTarget {
  readonly contentHash: string;
  readonly output: string;
  readonly pose: string;
}

const REQUESTED_SCHEMA = avatarRenderTryOnDataSchema.pick({
  avatarId: true,
  outfitId: true,
  options: true,
});

/**
 * Persists a finished try-on render into the `TryOnRender` cache. The ProcessingJob's `entityId`
 * is the outfit id. The cache row is keyed by the options that were *requested* (read from the
 * stored job payload) and stamped with the hash computed at request time
 * (`ProcessingJob.inputHash`), so a render started for an old avatar/outfit state can never be
 * served as if it matched the current one.
 *
 * Skips the cache write (and still completes the job) whenever it would be unsafe: deleted
 * rows, an id mismatch, or a missing hash. Throwing there would roll back the shared transaction
 * and leave the job non-terminal; an FK violation would do the same. Only a malformed worker
 * result or a job without `entityId` throws (the same as the other handlers); such a job stays
 * active until the stale-job sweep in `TryOnService` fails it.
 */
@Injectable()
export class AvatarTryOnResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.AVATAR_RENDER_TRY_ON;
  private readonly logger = new Logger(AvatarTryOnResultHandler.name);

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: JobRef,
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const outfitId = this.requireEntityId(job);
    const result = avatarRenderTryOnResultSchema.parse(rawResult);

    const target = await this.resolveCacheTarget(tx, job, outfitId, result);
    if (target && job.userId !== null) {
      await this.upsertRender(tx, job.userId, job.id, target, result);
    }
    return { entityId: outfitId };
  }

  async onFailed(
    _tx: Prisma.TransactionClient,
    job: JobRef,
    _error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    // A failed attempt must not disturb an older, still-valid cached render.
    return { entityId: this.requireEntityId(job) };
  }

  /** Returns what to cache under if (and only if) it is safe to cache this result, else null. */
  private async resolveCacheTarget(
    tx: Prisma.TransactionClient,
    job: JobRef,
    outfitId: string,
    result: AvatarRenderTryOnResult,
  ): Promise<CacheTarget | null> {
    if (job.userId === null) {
      this.skip(job, 'job has no owner');
      return null;
    }

    const record = await tx.processingJob.findUnique({
      where: { id: job.id },
      select: { inputHash: true, payload: true },
    });
    if (!record?.inputHash) {
      this.skip(job, 'job has no stored input hash');
      return null;
    }

    const requested = REQUESTED_SCHEMA.safeParse(record.payload);
    if (
      !requested.success ||
      requested.data.avatarId !== result.avatarId ||
      requested.data.outfitId !== result.outfitId ||
      requested.data.outfitId !== outfitId
    ) {
      this.skip(job, 'result does not match the requested avatar/outfit');
      return null;
    }

    if (!keysInsideJobFolder(job.userId, result.outfitId, job.id, result)) {
      this.skip(job, "worker returned keys outside the job's own folder");
      return null;
    }

    const [avatars, outfits] = await Promise.all([
      tx.avatar.count({ where: { id: result.avatarId, userId: job.userId } }),
      tx.outfit.count({ where: { id: result.outfitId, userId: job.userId } }),
    ]);
    if (avatars === 0 || outfits === 0) {
      this.skip(job, 'avatar or outfit no longer exists');
      return null;
    }
    return {
      contentHash: record.inputHash,
      output: requested.data.options.output,
      pose: requested.data.options.pose,
    };
  }

  private async upsertRender(
    tx: Prisma.TransactionClient,
    userId: string,
    jobId: string,
    target: CacheTarget,
    result: AvatarRenderTryOnResult,
  ): Promise<void> {
    const { output, pose, contentHash } = target;
    const fields = {
      avatarId: result.avatarId,
      contentHash,
      previewKey: result.previewKey,
      sceneKey: result.sceneKey,
      thumbnailKey: result.thumbnailKey,
      jobId,
    };
    await tx.tryOnRender.upsert({
      where: { userId_outfitId_output_pose: { userId, outfitId: result.outfitId, output, pose } },
      create: { userId, outfitId: result.outfitId, output, pose, ...fields },
      update: fields,
    });
  }

  private skip(job: JobRef, reason: string): void {
    this.logger.warn(`avatar:render-try-on job ${job.id}: not caching render (${reason})`);
  }

  private requireEntityId(job: JobRef): string {
    if (!job.entityId) {
      throw new Error(`ProcessingJob ${job.id} (avatar:render-try-on) is missing entityId`);
    }
    return job.entityId;
  }
}

/**
 * Artifacts must live under `users/{userId}/outfits/{outfitId}/try-on/{jobId}/` (CONTRACTS_AND_EVENTS.md §6).
 * The API later signs whatever key it stored, so a stray key would hand a user someone else's object.
 */
function keysInsideJobFolder(
  userId: string,
  outfitId: string,
  jobId: string,
  result: AvatarRenderTryOnResult,
): boolean {
  const folder = `users/${userId}/outfits/${outfitId}/try-on/${jobId}/`;
  return [result.previewKey, result.sceneKey, result.thumbnailKey].every(
    (key) => key === null || (key.startsWith(folder) && !key.includes('..')),
  );
}
