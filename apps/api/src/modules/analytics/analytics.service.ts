import { Injectable } from '@nestjs/common';
import {
  vendorAnalyticsResponseSchema,
  type GarmentCategory,
  type VendorAnalyticsResponse,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { VendorNotFoundException } from '../vendor/exceptions/vendor.exceptions';
import {
  buildVendorAnalytics,
  periodBounds,
  periodOf,
  type EventGroup,
  type SizeGroup,
} from './analytics-aggregation';

/**
 * The vendor dashboard's numbers (API_DESIGN.md §9, DATA_LIFECYCLE.md §6). The raw events and the
 * recommendation rows are read here and nowhere else: what leaves is `buildVendorAnalytics`' counts, run
 * through the response schema once more so a stray field on a suppressed bucket cannot get out.
 *
 * Built on read for one month. The nightly roll-up into aggregate tables and the 90-day prune of raw
 * events are not built (DATA_LIFECYCLE.md §3).
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async forVendorMember(userId: string, period?: string): Promise<VendorAnalyticsResponse> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendorId: true },
    });
    if (!membership) throw new VendorNotFoundException();
    return this.forVendor(membership.vendorId, period);
  }

  async forVendor(
    vendorId: string,
    period: string = periodOf(new Date()),
  ): Promise<VendorAnalyticsResponse> {
    const { from, to } = periodBounds(period);
    const [items, grouped, recommendations] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where: { vendorId },
        select: { id: true, category: true },
      }),
      this.prisma.catalogEvent.groupBy({
        by: ['catalogItemId', 'type', 'userId'],
        where: { vendorId, occurredAt: { gte: from, lt: to } },
        _count: { _all: true },
      }),
      this.prisma.sizeRecommendation.findMany({
        where: {
          createdAt: { gte: from, lt: to },
          outfitItem: { catalogItem: { vendorId } },
        },
        select: {
          recommendedSize: true,
          outfitItem: { select: { outfit: { select: { userId: true } } } },
        },
      }),
    ]);

    const categoryOf = new Map<string, GarmentCategory>(
      items.map((item) => [item.id, item.category as GarmentCategory]),
    );
    const events: EventGroup[] = [];
    for (const row of grouped) {
      const category = categoryOf.get(row.catalogItemId);
      if (category === undefined) continue; // the item was removed after the event; nothing to file it under
      events.push({ category, type: row.type, userId: row.userId, count: row._count._all });
    }
    const sizes: SizeGroup[] = recommendations.map((row) => ({
      size: row.recommendedSize,
      userId: row.outfitItem.outfit.userId,
      count: 1,
    }));

    return vendorAnalyticsResponseSchema.parse(buildVendorAnalytics({ period, events, sizes }));
  }
}
