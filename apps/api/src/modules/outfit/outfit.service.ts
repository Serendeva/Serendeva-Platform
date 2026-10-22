import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import {
  buildPaginationMeta,
  type CreateOutfitInput,
  type GarmentCategory,
  type OutfitListQuery,
  type OutfitResponse,
  type PaginationMeta,
} from '@serendeva/types';
import { isForeignKeyViolation } from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { GarmentNotFoundException } from '../wardrobe/exceptions/wardrobe.exceptions';
import {
  GarmentNotReadyException,
  OutfitLimitExceededException,
  OutfitNotFoundException,
} from './exceptions/outfit.exceptions';
import { OutfitViewService } from './outfit-view.service';

/** Maximum outfits per user (mirrors the 500-garment cap); a soft guard behind the route throttle. */
const MAX_OUTFITS_PER_USER = 500;

/** The columns every outfit response is shaped from (also used by the recommendation cache). */
export const OUTFIT_SELECT = {
  id: true,
  name: true,
  occasion: true,
  source: true,
  matchScore: true,
  isSaved: true,
  isGenerated: true,
  previewKey: true,
  reasoning: true,
  modelVersion: true,
  createdAt: true,
  items: {
    // Deterministic order: the try-on content hash and the worker payload depend on it.
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      category: true,
      catalogItemId: true,
      garment: {
        select: { id: true, name: true, status: true, thumbnailKey: true, processedImageKey: true },
      },
    },
  },
} satisfies Prisma.OutfitSelect;

/** Owner-scoped manual outfits built from the caller's wardrobe. */
@Injectable()
export class OutfitService {
  private readonly logger = new Logger(OutfitService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly view: OutfitViewService,
  ) {}

  async create(userId: string, input: CreateOutfitInput): Promise<OutfitResponse> {
    await this.assertWithinAllowance(userId);

    const garments = await this.loadReadyGarments(userId, input.garmentIds);

    // Items get strictly rising timestamps so the order of `garmentIds` survives the
    // (createdAt, id) ordering used everywhere outfits are read.
    const base = Date.now();
    try {
      const row = await this.prisma.outfit.create({
        data: {
          userId,
          name: input.name ?? null,
          occasion: input.occasion ?? null,
          source: 'WARDROBE',
          isGenerated: false,
          isSaved: true,
          items: {
            create: garments.map(({ id, category }, index) => ({
              garmentId: id,
              category,
              createdAt: new Date(base + index),
            })),
          },
        },
        select: OUTFIT_SELECT,
      });
      return this.view.toResponse(row);
    } catch (err) {
      // A garment deleted between the ownership check and the insert.
      if (isForeignKeyViolation(err)) {
        throw new GarmentNotFoundException();
      }
      throw err;
    }
  }

  /** Keeps a suggestion. Idempotent: saving an already saved outfit changes nothing. */
  /**
   * Keeps an outfit (typically an AI suggestion). Keeping one uses up the same 500-outfit allowance as
   * creating one, otherwise saving suggestions would walk around the cap. An outfit that is already kept,
   * or that already counts (a hand-made one), is answered as is: saving twice is never an error.
   */
  async save(userId: string, outfitId: string): Promise<OutfitResponse> {
    const outfit = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: { isSaved: true, isGenerated: true },
    });
    if (!outfit) throw new OutfitNotFoundException();
    if (outfit.isSaved) return this.get(userId, outfitId);
    if (outfit.isGenerated) await this.assertWithinAllowance(userId);

    const { count } = await this.prisma.outfit.updateMany({
      where: { id: outfitId, userId },
      data: { isSaved: true },
    });
    if (count === 0) throw new OutfitNotFoundException();
    return this.get(userId, outfitId);
  }

  async get(userId: string, outfitId: string): Promise<OutfitResponse> {
    const row = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: OUTFIT_SELECT,
    });
    if (!row) throw new OutfitNotFoundException();
    return this.view.toResponse(row);
  }

  async list(
    userId: string,
    query: OutfitListQuery,
  ): Promise<{ items: OutfitResponse[]; meta: PaginationMeta }> {
    const where: Prisma.OutfitWhereInput = { userId };
    if (query.occasion) where.occasion = query.occasion;
    if (query.isSaved !== undefined) where.isSaved = query.isSaved;

    const [rows, total] = await Promise.all([
      this.prisma.outfit.findMany({
        where,
        select: OUTFIT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.outfit.count({ where }),
    ]);
    const items = await this.view.toResponses(rows);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  /**
   * R2 first, row second (DATA_LIFECYCLE.md §5): a failed cleanup leaves a retryable row, not
   * orphans. Then a best-effort second sweep, because a try-on render the worker was still
   * uploading when the first sweep ran would otherwise survive the outfit.
   */
  async remove(userId: string, outfitId: string): Promise<void> {
    const owned = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: { id: true },
    });
    if (!owned) throw new OutfitNotFoundException();

    const folder = `users/${userId}/outfits/${outfitId}/`;
    await this.storage.deletePrefix(folder);
    await this.prisma.outfit.deleteMany({ where: { id: outfitId, userId } });
    try {
      await this.storage.deletePrefix(folder);
    } catch (err) {
      // The row is already gone; the orphan sweep job will pick up whatever is left.
      this.logger.warn(
        `Second storage sweep failed for deleted outfit ${outfitId}: ${String(err)}`,
      );
    }
  }

  /** Every id must be the caller's, READY and categorised; returned in the order requested. */
  /**
   * Unsaved AI suggestions are disposable: only outfits the user made or kept use up the allowance.
   * Count-then-write like the rest of the cap: two requests racing at 499 can both pass, overshooting
   * by a few outfits at worst, which is acceptable for a storage guard.
   */
  private async assertWithinAllowance(userId: string): Promise<void> {
    const outfitCount = await this.prisma.outfit.count({
      where: { userId, OR: [{ isGenerated: false }, { isSaved: true }] },
    });
    if (outfitCount >= MAX_OUTFITS_PER_USER) throw new OutfitLimitExceededException();
  }

  private async loadReadyGarments(
    userId: string,
    garmentIds: readonly string[],
  ): Promise<{ id: string; category: GarmentCategory }[]> {
    const rows = await this.prisma.garment.findMany({
      where: { id: { in: [...garmentIds] }, userId },
      select: { id: true, status: true, category: true },
    });
    if (rows.length !== garmentIds.length) throw new GarmentNotFoundException();

    const byId = new Map(rows.map((row) => [row.id, row]));
    return garmentIds.map((id) => {
      const row = byId.get(id);
      if (!row) throw new GarmentNotFoundException();
      if (row.status !== 'READY' || row.category === null) throw new GarmentNotReadyException();
      return { id, category: row.category };
    });
  }
}
