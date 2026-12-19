import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, type Avatar, type BodyMetrics } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type AvatarGenerateData,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { WorkerStorageService } from '../../infrastructure/storage/worker-storage.service';
import { ATTEMPT_FAILED_MESSAGE, settleFailedAttempt } from './avatar-attempt';
import { QueueService } from '../../infrastructure/queue/queue.service';
import {
  AvatarGenerationInProgressException,
  AvatarHeightRequiredException,
  AvatarNotFoundException,
} from './exceptions/avatar.exceptions';

interface AvatarPhotos {
  frontPhoto?: Express.Multer.File;
  sidePhoto?: Express.Multer.File;
  /** The height the person stated with the request, in centimetres. */
  heightCm?: number;
}

@Injectable()
export class AvatarService {
  private readonly logger = new Logger(AvatarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    // Body photos live in the worker's bucket, never in the assets bucket (docs/decisions/worker-bucket.md).
    private readonly workerStorage: WorkerStorageService,
    private readonly queue: QueueService,
  ) {}

  async createOrRegenerate(userId: string, photos: AvatarPhotos, traceId: string): Promise<Avatar> {
    // sidePhoto is purely positional in the bodyPhotoKeys array the worker consumes
    // (CONTRACTS_AND_EVENTS.md §3.5) -- a side-only request would build a bare,
    // unlabelled ['side.jpg'] array that a worker reading element 0 as "front" would
    // silently mis-generate from. sidePhoto is only ever valid alongside frontPhoto.
    if (photos.sidePhoto && !photos.frontPhoto) {
      throw new BadRequestException('sidePhoto requires frontPhoto to also be provided');
    }

    const bodyMetrics = await this.prisma.bodyMetrics.findUnique({ where: { userId } });
    if (!photos.frontPhoto && !bodyMetrics) {
      throw new BadRequestException(
        'frontPhoto is required when no existing body metrics are on file',
      );
    }

    // The photo flow scales the body from the stated height, so it must exist before anything is made. The
    // request's own value wins; else the height saved in the body metrics. No photo: the saved measurements
    // carry the height and nothing is required here.
    const declaredHeightCm = photos.heightCm ?? bodyMetrics?.height ?? null;
    if (photos.frontPhoto && declaredHeightCm === null) throw new AvatarHeightRequiredException();

    // Record-before-upload (DATA_LIFECYCLE.md §2). This is also the sole concurrency
    // guard: the previous read-then-upsert (findUnique check, then a separate upsert)
    // left a TOCTOU window where two concurrent requests could both observe a
    // non-GENERATING status and both proceed to enqueue. claimGenerating replaces that
    // with a single atomic conditional write, closing the race.
    const avatar = await this.claimGenerating(userId);
    let jobId: string | null = null;

    try {
      // Created before any upload -- the transient body-photo R2 key scheme is keyed by
      // jobId, not avatarId (CONTRACTS_AND_EVENTS.md §6), so the job must exist first.
      // payload starts empty and is overwritten below in the same request, mirroring
      // wardrobe's originalImageKey placeholder pattern. Inside the try so a failure here
      // (e.g. a DB constraint violation) is caught below and marks Avatar FAILED instead
      // of leaving it stuck GENERATING -- GENERATING is the sole concurrency guard, so an
      // uncaught failure here would permanently lock the user out of regeneration.
      const job = await this.prisma.processingJob.create({
        data: {
          type: JOB_TYPES.AVATAR_GENERATE,
          status: 'QUEUED',
          contractVersion: CONTRACT_VERSION,
          traceId,
          payload: {},
          userId,
          entityId: avatar.id,
          entityType: 'avatar',
        },
      });
      jobId = job.id;

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { skinTone: true },
      });

      const bodyPhotoKeys: string[] = [];
      if (photos.frontPhoto) {
        bodyPhotoKeys.push(
          await this.workerStorage.uploadSanitized(
            photos.frontPhoto,
            `tmp/body-photos/${userId}/${job.id}/front`,
          ),
        );
      }
      if (photos.sidePhoto) {
        bodyPhotoKeys.push(
          await this.workerStorage.uploadSanitized(
            photos.sidePhoto,
            `tmp/body-photos/${userId}/${job.id}/side`,
          ),
        );
      }

      const payload: AvatarGenerateData = {
        avatarId: avatar.id,
        measurements: bodyMetrics ? this.mapMeasurements(bodyMetrics) : {},
        skinTone: user?.skinTone ?? null,
        bodyPhotoKeys: bodyPhotoKeys.length > 0 ? bodyPhotoKeys : null,
        declaredHeightCm,
      };

      await this.prisma.processingJob.update({ where: { id: job.id }, data: { payload } });
      const updated = await this.prisma.avatar.update({
        where: { id: avatar.id },
        data: { jobId: job.id },
      });

      await this.queue.enqueue(
        QUEUE_NAMES.AVATAR,
        JOB_TYPES.AVATAR_GENERATE,
        job.id,
        traceId,
        userId,
        payload,
      );

      return updated;
    } catch (err) {
      // DATA_LIFECYCLE.md §2 step 6 -- on any failure mid-sequence, end the attempt so the row is
      // never stuck at GENERATING (the sole concurrency guard: stuck = locked out of regenerating).
      await this.abandonAttempt(userId, avatar.id, jobId);
      throw err;
    }
  }

  /**
   * Undoes a failed attempt. Every step is best effort and independent: a cleanup failure must
   * neither mask the original error (the caller rethrows it) nor stop the remaining steps.
   *
   * - The avatar returns to READY with its old model if it had one, else FAILED (settleFailedAttempt).
   * - The job row created before the upload is closed (otherwise it sits QUEUED forever in
   *   `GET /jobs?status=active`) and pulled from the queue in case enqueue reached Redis before
   *   it threw, so the worker never runs a job nobody is waiting for.
   * - Body photos already uploaded are deleted now rather than at the 24 h lifecycle sweep.
   */
  private async abandonAttempt(
    userId: string,
    avatarId: string,
    jobId: string | null,
  ): Promise<void> {
    const steps: [string, () => Promise<unknown>][] = [
      [
        'settle avatar',
        () =>
          settleFailedAttempt(this.prisma, {
            avatarId,
            message: ATTEMPT_FAILED_MESSAGE,
            ...(jobId ? { jobId } : {}),
          }),
      ],
    ];
    if (jobId) {
      steps.push(
        ['close job', () => this.abortJob(jobId)],
        ['remove queued job', () => this.queue.removeJob(QUEUE_NAMES.AVATAR, jobId)],
        [
          'delete body photos',
          () => this.workerStorage.deletePrefix(`tmp/body-photos/${userId}/${jobId}/`),
        ],
      );
    }
    for (const [name, run] of steps) {
      try {
        await run();
      } catch (cleanupErr) {
        this.logger.error(`Avatar attempt cleanup step "${name}" failed: ${String(cleanupErr)}`);
      }
    }
  }

  private async abortJob(jobId: string): Promise<void> {
    await this.prisma.processingJob.updateMany({
      where: { id: jobId, status: { in: ['QUEUED', 'PROCESSING'] } },
      data: {
        status: 'FAILED',
        errorCode: 'ATTEMPT_ABORTED',
        errorMessage: ATTEMPT_FAILED_MESSAGE,
        completedAt: new Date(),
      },
    });
  }

  async getAvatar(userId: string): Promise<Avatar> {
    const avatar = await this.prisma.avatar.findUnique({ where: { userId } });
    if (!avatar) throw new AvatarNotFoundException();
    return avatar;
  }

  async deleteAvatar(userId: string): Promise<void> {
    const avatar = await this.getAvatar(userId); // ownership + existence check
    // R2 objects first, row second (DATA_LIFECYCLE.md §5).
    await this.storage.deletePrefix(`users/${userId}/avatar/${avatar.id}/`);
    await this.prisma.avatar.delete({ where: { id: avatar.id } });
  }

  // Atomic conditional claim of the GENERATING state -- the sole concurrency guard for
  // this module (design spec §"Avatar create/read/delete" step 1). Mirrors the
  // updateMany race-guard idiom in job-result.service.ts: a plain findUnique-then-write
  // leaves a TOCTOU window between the read and the write where two concurrent requests
  // for the same user can both observe a claimable status and both proceed to enqueue.
  //
  // 1. Try to atomically flip an existing non-GENERATING row to GENERATING. If exactly
  //    one row is affected, this request won the claim (covers regenerate-after-
  //    READY/FAILED).
  // 2. If zero rows were affected, either no Avatar row exists yet for this user, or one
  //    exists and is already GENERATING. Re-fetch to distinguish the two: existing row
  //    present -> another request already holds GENERATING, 409. No row -> fall through
  //    to first-ever creation.
  // 3. `create` can itself race with another `create` for the same userId (Avatar.userId
  //    is @unique) -- both requests can observe "no row" and both attempt to create. The
  //    loser hits Prisma's unique-constraint violation (P2002); by the time that happens
  //    the winner has already set the row to GENERATING, so "still processing" (409) is
  //    the correct answer for the loser too, same as the auth module's createUser/
  //    google-auth create-race precedent.
  private async claimGenerating(userId: string): Promise<Avatar> {
    const { count } = await this.prisma.avatar.updateMany({
      where: { userId, status: { not: 'GENERATING' } },
      // jobId cleared: the new attempt records its own once its job exists, and until then a
      // failure from the previous attempt's job must not be mistaken for this one's.
      data: { status: 'GENERATING', errorMessage: null, jobId: null },
    });
    if (count === 1) {
      // findUnique, not findUniqueOrThrow: the row can vanish in the sub-millisecond window
      // between this claim succeeding and the read-back (e.g. a concurrent DELETE /avatar
      // racing the exact moment this request just claimed GENERATING). findUniqueOrThrow
      // would surface Prisma's uncaught not-found error as a raw 500; a null here is a
      // genuine "your avatar vanished out from under this request" case, handled cleanly.
      const claimed = await this.prisma.avatar.findUnique({ where: { userId } });
      if (!claimed) {
        throw new AvatarNotFoundException();
      }
      return claimed;
    }

    const existing = await this.prisma.avatar.findUnique({ where: { userId } });
    if (existing) {
      throw new AvatarGenerationInProgressException();
    }

    try {
      return await this.prisma.avatar.create({ data: { userId, status: 'GENERATING' } });
    } catch (err) {
      // Narrowed to the userId constraint specifically (not just any P2002): Avatar
      // currently has exactly one unique constraint, but this guards against silently
      // misclassifying an unrelated future unique-constraint violation as "someone else is
      // generating" if a second unique column is ever added.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002' &&
        (err.meta?.target as string[] | undefined)?.includes('userId')
      ) {
        throw new AvatarGenerationInProgressException();
      }
      throw err;
    }
  }

  // Maps BodyMetrics' cm-valued columns to the flat key convention body:measure's result
  // schema already uses (CONTRACTS_AND_EVENTS.md §3.4) -- weight/footLength/footWidth are
  // dropped, not part of the avatar mesh input. Nulls are omitted, not coerced to 0.
  private mapMeasurements(bm: BodyMetrics): Record<string, number> {
    const entries: [string, number | null][] = [
      ['heightCm', bm.height],
      ['chestCm', bm.chest],
      ['waistCm', bm.waist],
      ['hipsCm', bm.hips],
      ['shoulderWidthCm', bm.shoulderWidth],
      ['armLengthCm', bm.armLength],
      ['inseamCm', bm.inseam],
      ['neckCircCm', bm.neckCirc],
    ];
    return Object.fromEntries(
      entries.filter((entry): entry is [string, number] => entry[1] !== null),
    );
  }
}
