import { Injectable } from '@nestjs/common';
import type { WearEntryResponse, WearOutfitInput } from '@serendeva/types';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { OutfitNotFoundException } from './exceptions/outfit.exceptions';
import { utcDayStart } from './recommendation/recommendation.constants';

const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRY_SELECT = { id: true, outfitId: true, wornAt: true, rating: true, notes: true } as const;

type EntryRow = {
  id: string;
  outfitId: string;
  wornAt: Date;
  rating: number | null;
  notes: string | null;
};

export interface WearResult {
  readonly entry: WearEntryResponse;
  /** False when the outfit was already marked as worn today and that entry is being returned. */
  readonly created: boolean;
}

/**
 * Marks an outfit as worn: one history entry, and the wear counters of its garments, together or
 * not at all. At most one wear per outfit per UTC day is enforced by a unique index
 * (`outfit_history_one_per_day_key`), so a double tap, a retry or two devices cannot inflate the
 * counters the recommender uses to avoid repeating outfits.
 */
@Injectable()
export class OutfitWearService {
  constructor(private readonly prisma: PrismaService) {}

  async wear(
    userId: string,
    outfitId: string,
    input: WearOutfitInput,
    now: Date = new Date(),
  ): Promise<WearResult> {
    const outfit = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: { id: true, items: { select: { garmentId: true } } },
    });
    if (!outfit) throw new OutfitNotFoundException();
    // Vendor catalog items have no garment of ours to count.
    const garmentIds = outfit.items.flatMap((i) => (i.garmentId === null ? [] : [i.garmentId]));

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.outfitHistory.create({
          data: {
            userId,
            outfitId,
            wornAt: now,
            rating: input.rating ?? null,
            notes: input.notes ?? null,
          },
          select: ENTRY_SELECT,
        });
        if (garmentIds.length > 0) {
          await tx.garment.updateMany({
            where: { id: { in: garmentIds }, userId },
            data: { wearCount: { increment: 1 }, lastWornAt: now },
          });
        }
        return created;
      });
      return { entry: toEntry(row), created: true };
    } catch (err) {
      // The outfit was deleted between the ownership check and the insert.
      if (isForeignKeyViolation(err)) throw new OutfitNotFoundException();
      if (!isUniqueViolation(err)) throw err;
      // Already worn today: the failed transaction rolled back, so nothing was counted twice.
      const start = utcDayStart(now);
      const existing = await this.prisma.outfitHistory.findFirst({
        where: {
          userId,
          outfitId,
          wornAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) },
        },
        orderBy: { wornAt: 'asc' },
        select: ENTRY_SELECT,
      });
      // The clashing entry vanished before we could read it: only deleting the outfit does that.
      if (!existing) throw new OutfitNotFoundException();
      return { entry: toEntry(existing), created: false };
    }
  }
}

function toEntry(row: EntryRow): WearEntryResponse {
  return {
    id: row.id,
    outfitId: row.outfitId,
    wornAt: row.wornAt.toISOString(),
    rating: row.rating,
    notes: row.notes,
  };
}
