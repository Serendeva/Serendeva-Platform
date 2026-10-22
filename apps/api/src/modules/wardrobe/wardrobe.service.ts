import { Injectable } from '@nestjs/common';
import type { Garment } from '@serendeva/database';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type CreateGarmentInput,
  type UpdateGarmentInput,
  type ListGarmentsQuery,
  type PaginationMeta,
  buildPaginationMeta,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  FileTooLargeException,
  InvalidFileTypeException,
} from '../../infrastructure/storage/storage.exceptions';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { JobQueueLimitException } from '../../common/exceptions/job-queue-limit.exception';
import {
  GarmentLimitExceededException,
  GarmentNotFoundException,
} from './exceptions/wardrobe.exceptions';

const MAX_GARMENTS_PER_USER = 500;
const MAX_ACTIVE_PROCESS_JOBS_PER_USER = 5;

@Injectable()
export class WardrobeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  async createGarment(
    userId: string,
    dto: CreateGarmentInput,
    file: Express.Multer.File,
    traceId: string,
  ): Promise<Garment> {
    const [garmentCount, activeJobCount] = await Promise.all([
      this.prisma.garment.count({ where: { userId } }),
      this.prisma.processingJob.count({
        where: {
          userId,
          type: JOB_TYPES.GARMENT_PROCESS,
          status: { in: ['QUEUED', 'PROCESSING'] },
        },
      }),
    ]);
    if (garmentCount >= MAX_GARMENTS_PER_USER) throw new GarmentLimitExceededException();
    if (activeJobCount >= MAX_ACTIVE_PROCESS_JOBS_PER_USER) {
      throw new JobQueueLimitException();
    }

    // Record-before-upload (DATA_LIFECYCLE.md §2) -- every R2 object has an owning row from birth.
    // originalImageKey is NOT NULL in the schema but unknown until the upload completes below;
    // the placeholder is overwritten in the same request before any reader can observe it.
    const garment = await this.prisma.garment.create({
      data: { userId, status: 'UPLOADING', originalImageKey: '', ...dto },
    });

    try {
      const originalImageKey = await this.storage.uploadSanitized(
        file,
        `users/${userId}/garments/${garment.id}/original`,
      );

      const job = await this.prisma.processingJob.create({
        data: {
          type: JOB_TYPES.GARMENT_PROCESS,
          status: 'QUEUED',
          contractVersion: CONTRACT_VERSION,
          traceId,
          payload: { garmentId: garment.id, originalImageKey, options: { generate3d: false } },
          userId,
          entityId: garment.id,
          entityType: 'garment',
        },
      });

      const updated = await this.prisma.garment.update({
        where: { id: garment.id },
        data: { originalImageKey, status: 'PROCESSING', jobId: job.id },
      });

      await this.queue.enqueue(
        QUEUE_NAMES.GARMENT,
        JOB_TYPES.GARMENT_PROCESS,
        job.id,
        traceId,
        userId,
        { garmentId: garment.id, originalImageKey, options: { generate3d: false } },
      );

      return updated;
    } catch (err) {
      // The client sent an unusable file: nothing was stored and nothing can be retried, so drop
      // the placeholder row instead of leaving a FAILED ghost that counts toward the garment limit.
      if (err instanceof InvalidFileTypeException || err instanceof FileTooLargeException) {
        await this.prisma.garment.deleteMany({ where: { id: garment.id } });
        throw err;
      }
      // DATA_LIFECYCLE.md §2 step 6 -- on any failure mid-sequence, mark FAILED so the row is
      // visible/retryable rather than stuck at UPLOADING/PROCESSING forever. The nightly sweeper
      // is a backstop for crashes this catch can't see, not a substitute for it.
      await this.prisma.garment.update({
        where: { id: garment.id },
        data: {
          status: 'FAILED',
          errorMessage: 'Garment upload/processing failed. Please try again.',
        },
      });
      throw err;
    }
  }

  async listGarments(
    userId: string,
    query: ListGarmentsQuery,
  ): Promise<{ items: Garment[]; meta: PaginationMeta }> {
    const where = {
      userId,
      ...(query.category && { category: query.category }),
      ...(query.style && { style: query.style }),
      ...(query.season && { season: { has: query.season } }),
      ...(query.isFavorite !== undefined && { isFavorite: query.isFavorite }),
    };
    const [items, total] = await Promise.all([
      this.prisma.garment.findMany({
        where,
        orderBy: { [query.sort]: query.order },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.garment.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async getGarment(userId: string, id: string): Promise<Garment> {
    const garment = await this.prisma.garment.findFirst({ where: { id, userId } });
    if (!garment) throw new GarmentNotFoundException();
    return garment;
  }

  async updateGarment(userId: string, id: string, dto: UpdateGarmentInput): Promise<Garment> {
    await this.getGarment(userId, id); // ownership check, throws GarmentNotFoundException
    return this.prisma.garment.update({ where: { id }, data: dto });
  }

  async deleteGarment(userId: string, id: string): Promise<void> {
    await this.getGarment(userId, id); // ownership check
    // R2 objects first, row second (DATA_LIFECYCLE.md §5) -- a dangling row is visible/fixable,
    // an orphaned object is invisible cost and a privacy liability.
    await this.storage.deletePrefix(`users/${userId}/garments/${id}/`);
    await this.prisma.garment.delete({ where: { id } });
  }

  async getStats(
    userId: string,
  ): Promise<{ totalCount: number; byCategory: Record<string, number>; mostWorn: Garment[] }> {
    const [totalCount, byCategoryRows, mostWorn] = await Promise.all([
      this.prisma.garment.count({ where: { userId } }),
      this.prisma.garment.groupBy({ by: ['category'], where: { userId }, _count: true }),
      this.prisma.garment.findMany({ where: { userId }, orderBy: { wearCount: 'desc' }, take: 10 }),
    ]);
    const byCategory = Object.fromEntries(
      byCategoryRows.map((row: { category: string | null; _count: number }) => [
        row.category ?? 'UNCATEGORIZED',
        row._count,
      ]),
    );
    return { totalCount, byCategory, mostWorn };
  }
}
