import { Injectable } from '@nestjs/common';
import { CATALOG_EVENT_TYPE, type TrackCatalogEventInput } from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';

/** The same shopper opening or tapping the same item twice inside this window counts once. */
export const EVENT_DEDUPE_WINDOW_MS = 60_000;

/**
 * Records what a shopper did with a vendor's catalog item (impression or click). Everything that matters
 * is taken on the server: the vendor from the item and the user from the token, so the body cannot name
 * either. This is what makes "distinct users" a count of real accounts for the k-anonymity floor.
 *
 * Tracking is best effort and answers the same way whatever happened, so it cannot be used to find out
 * which item ids exist, which are switched off, or which events were dropped as repeats.
 */
@Injectable()
export class CatalogEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async track(userId: string, input: TrackCatalogEventInput): Promise<void> {
    const item = await this.prisma.catalogItem.findFirst({
      where: { id: input.catalogItemId, isActive: true, vendor: { isActive: true } },
      select: { id: true, vendorId: true },
    });
    if (!item) return;

    // A vendor's own staff browsing their catalog must not move the vendor's numbers.
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendorId: true },
    });
    if (membership?.vendorId === item.vendorId) return;

    const repeat = await this.prisma.catalogEvent.findFirst({
      where: {
        catalogItemId: item.id,
        userId,
        type: input.type,
        occurredAt: { gte: new Date(Date.now() - EVENT_DEDUPE_WINDOW_MS) },
      },
      select: { id: true },
    });
    if (repeat) return;

    const event = this.prisma.catalogEvent.create({
      data: {
        catalogItemId: item.id,
        vendorId: item.vendorId,
        type: input.type,
        userId,
        ...(input.context ? { context: input.context } : {}),
      },
      select: { id: true },
    });
    if (input.type === CATALOG_EVENT_TYPE.CLICK) {
      // The denormalised counter on the item keeps pace with the events (schema: "convenience counter").
      await this.prisma.$transaction([
        event,
        this.prisma.catalogItem.update({
          where: { id: item.id },
          data: { clickCount: { increment: 1 } },
          select: { id: true },
        }),
      ]);
    } else {
      await event;
    }
  }
}
