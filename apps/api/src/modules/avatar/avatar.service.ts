import { BadRequestException, Injectable } from '@nestjs/common';
import type { Avatar, BodyMetrics } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type AvatarGenerateData,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import {
  AvatarGenerationInProgressException,
  AvatarNotFoundException,
} from './exceptions/avatar.exceptions';

interface AvatarPhotos {
  frontPhoto?: Express.Multer.File;
  sidePhoto?: Express.Multer.File;
}

@Injectable()
export class AvatarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  async createOrRegenerate(userId: string, photos: AvatarPhotos, traceId: string): Promise<Avatar> {
    const existing = await this.prisma.avatar.findUnique({ where: { userId } });
    if (existing?.status === 'GENERATING') {
      throw new AvatarGenerationInProgressException();
    }

    const bodyMetrics = await this.prisma.bodyMetrics.findUnique({ where: { userId } });
    if (!photos.frontPhoto && !bodyMetrics) {
      throw new BadRequestException(
        'frontPhoto is required when no existing body metrics are on file',
      );
    }

    // Record-before-upload (DATA_LIFECYCLE.md §2) -- upsert so first-generation (create) and
    // regenerate (update the unique-per-user row) share one code path.
    const avatar = await this.prisma.avatar.upsert({
      where: { userId },
      create: { userId, status: 'GENERATING' },
      update: { status: 'GENERATING', errorMessage: null },
    });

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

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { skinTone: true },
      });

      const bodyPhotoKeys: string[] = [];
      if (photos.frontPhoto) {
        bodyPhotoKeys.push(
          await this.storage.uploadSanitized(
            photos.frontPhoto,
            `tmp/body-photos/${userId}/${job.id}/front`,
          ),
        );
      }
      if (photos.sidePhoto) {
        bodyPhotoKeys.push(
          await this.storage.uploadSanitized(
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
      };

      await this.prisma.processingJob.update({ where: { id: job.id }, data: { payload } });
      const updated = await this.prisma.avatar.update({
        where: { id: avatar.id },
        data: { jobId: job.id },
      });

      await this.queue.enqueue(QUEUE_NAMES.AVATAR, JOB_TYPES.AVATAR_GENERATE, job.id, payload);

      return updated;
    } catch (err) {
      // DATA_LIFECYCLE.md §2 step 6 -- on any failure mid-sequence, mark FAILED so the row is
      // visible/retryable rather than stuck at GENERATING forever.
      await this.prisma.avatar.update({
        where: { id: avatar.id },
        data: {
          status: 'FAILED',
          errorMessage: 'Avatar generation failed. Please try again.',
        },
      });
      throw err;
    }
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
