import { Injectable } from '@nestjs/common';
import type { Garment, Prisma } from '@serendeva/database';
import {
  ANALYSIS_FORGOTTEN_LIMIT,
  ANALYSIS_MOST_WORN_LIMIT,
  ANALYSIS_UNWORN_DAYS,
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  type CreateGarmentInput,
  type UpdateGarmentInput,
  type ListGarmentsQuery,
  type PaginationMeta,
  UNCATEGORIZED_BUCKET,
  UNSTYLED_BUCKET,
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
import { GARMENT_RESPONSE_SELECT, type GarmentResponseSource } from './dto/garment-response.dto';
import { buildGarmentOrderBy } from './garment-order.util';
import { escapeLikeTerm } from './garment-search.util';
import {
  GarmentLimitExceededException,
  GarmentNotFoundException,
} from './exceptions/wardrobe.exceptions';

const MAX_GARMENTS_PER_USER = 500;
const MAX_ACTIVE_PROCESS_JOBS_PER_USER = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What `getAnalysis` hands the controller; the controller turns the garments into responses. */
export interface WardrobeAnalysis {
  readonly totalCount: number;
  readonly readyCount: number;
  readonly favoriteCount: number;
  readonly wornLast30Days: number;
  readonly neverWornCount: number;
  readonly unwornForDays30: number;
  readonly byCategory: Record<string, number>;
  readonly byStyle: Record<string, number>;
  readonly mostWorn: GarmentResponseSource[];
  readonly forgotten: GarmentResponseSource[];
}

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
    const where: Prisma.GarmentWhereInput = {
      userId,
      // Prisma does not escape LIKE wildcards in `contains`, so the term is escaped here to match literally.
      ...(query.search && {
        name: { contains: escapeLikeTerm(query.search), mode: 'insensitive' },
      }),
      ...(query.category && { category: query.category }),
      ...(query.style && { style: query.style }),
      ...(query.season && { season: { has: query.season } }),
      ...(query.isFavorite !== undefined && { isFavorite: query.isFavorite }),
    };
    const [items, total] = await Promise.all([
      this.prisma.garment.findMany({
        where,
        orderBy: buildGarmentOrderBy(query.sort, query.order),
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

  /**
   * Closet insights from existing rows (no AI, no new tables). Eight queries in one repeatable-read
   * transaction, so the counts describe a single moment and `wornLast30Days + unwornForDays30`
   * always equals `readyCount`. Everything except `totalCount` covers READY garments only: a garment
   * still processing (or failed) has no category, photo or wear history to speak of.
   *
   * "Worn within 30 days" means `lastWornAt >= now - 30 days`; a garment last worn exactly 30 days
   * ago still counts as worn, and one worn a millisecond earlier does not.
   */
  async getAnalysis(userId: string, now: Date = new Date()): Promise<WardrobeAnalysis> {
    const cutoff = new Date(now.getTime() - ANALYSIS_UNWORN_DAYS * DAY_MS);
    const ready = { userId, status: 'READY' } as const;

    const {
      statusRows,
      favoriteCount,
      wornLast30Days,
      neverWornCount,
      categoryRows,
      styleRows,
      mostWorn,
      forgotten,
    } = await this.prisma.$transaction(
      async (tx) => {
        const [
          statusRows,
          favoriteCount,
          wornLast30Days,
          neverWornCount,
          categoryRows,
          styleRows,
          mostWorn,
          forgotten,
        ] = await Promise.all([
          tx.garment.groupBy({ by: ['status'], where: { userId }, _count: { _all: true } }),
          tx.garment.count({ where: { ...ready, isFavorite: true } }),
          tx.garment.count({ where: { ...ready, lastWornAt: { gte: cutoff } } }),
          tx.garment.count({ where: { ...ready, wearCount: 0 } }),
          tx.garment.groupBy({ by: ['category'], where: ready, _count: { _all: true } }),
          tx.garment.groupBy({ by: ['style'], where: ready, _count: { _all: true } }),
          tx.garment.findMany({
            where: { ...ready, wearCount: { gt: 0 } },
            orderBy: [
              { wearCount: 'desc' },
              { lastWornAt: { sort: 'desc', nulls: 'last' } },
              { id: 'asc' },
            ],
            take: ANALYSIS_MOST_WORN_LIMIT,
            select: GARMENT_RESPONSE_SELECT,
          }),
          tx.garment.findMany({
            where: { ...ready, OR: [{ lastWornAt: null }, { lastWornAt: { lt: cutoff } }] },
            orderBy: [
              { lastWornAt: { sort: 'asc', nulls: 'first' } },
              { createdAt: 'asc' },
              { id: 'asc' },
            ],
            take: ANALYSIS_FORGOTTEN_LIMIT,
            select: GARMENT_RESPONSE_SELECT,
          }),
        ]);
        return {
          statusRows,
          favoriteCount,
          wornLast30Days,
          neverWornCount,
          categoryRows,
          styleRows,
          mostWorn,
          forgotten,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );

    const totalCount = statusRows.reduce((sum, row) => sum + row._count._all, 0);
    const readyCount = statusRows.find((row) => row.status === 'READY')?._count._all ?? 0;
    return {
      totalCount,
      readyCount,
      favoriteCount,
      wornLast30Days,
      neverWornCount,
      unwornForDays30: readyCount - wornLast30Days,
      byCategory: Object.fromEntries(
        categoryRows.map((row) => [row.category ?? UNCATEGORIZED_BUCKET, row._count._all]),
      ),
      byStyle: Object.fromEntries(
        styleRows.map((row) => [row.style ?? UNSTYLED_BUCKET, row._count._all]),
      ),
      mostWorn,
      forgotten,
    };
  }
}
