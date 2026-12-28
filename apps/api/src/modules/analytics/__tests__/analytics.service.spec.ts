import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VendorNotFoundException } from '../../vendor/exceptions/vendor.exceptions';
import { AnalyticsService } from '../analytics.service';

type Grouped = {
  catalogItemId: string;
  type: 'IMPRESSION' | 'CLICK';
  userId: string | null;
  _count: { _all: number };
};

const grouped = (
  catalogItemId: string,
  type: Grouped['type'],
  userId: string | null,
  n = 1,
): Grouped => ({
  catalogItemId,
  type,
  userId,
  _count: { _all: n },
});

function setup(
  rows: { items?: { id: string; category: string }[]; groups?: Grouped[]; sizes?: unknown[] } = {},
) {
  const prisma = {
    vendorMember: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) =>
        where.userId === 'member_1' ? { vendorId: 'ven_1' } : null,
      ),
    },
    catalogItem: { findMany: vi.fn(async () => rows.items ?? [{ id: 'item_1', category: 'TOP' }]) },
    catalogEvent: { groupBy: vi.fn(async () => rows.groups ?? []) },
    sizeRecommendation: { findMany: vi.fn(async () => rows.sizes ?? []) },
  };
  return { prisma, service: new AnalyticsService(prisma as never) };
}

describe('AnalyticsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
    return () => vi.useRealTimers();
  });

  it('answers a vendor member for their own vendor and the current month by default', async () => {
    const { service, prisma } = setup();
    const result = await service.forVendorMember('member_1');
    expect(result.period).toBe('2026-12');
    expect(prisma.catalogEvent.groupBy).toHaveBeenCalledWith({
      by: ['catalogItemId', 'type', 'userId'],
      where: {
        vendorId: 'ven_1',
        occurredAt: {
          gte: new Date('2026-12-01T00:00:00.000Z'),
          lt: new Date('2027-01-01T00:00:00.000Z'),
        },
      },
      _count: { _all: true },
    });
  });

  it('refuses an account that is not a vendor member', async () => {
    const { service } = setup();
    await expect(service.forVendorMember('stranger')).rejects.toBeInstanceOf(
      VendorNotFoundException,
    );
  });

  it('scopes every query to the vendor and the month asked for', async () => {
    const { service, prisma } = setup();
    await service.forVendor('ven_1', '2026-02');
    const range = {
      gte: new Date('2026-02-01T00:00:00.000Z'),
      lt: new Date('2026-03-01T00:00:00.000Z'),
    };
    expect(prisma.catalogItem.findMany).toHaveBeenCalledWith({
      where: { vendorId: 'ven_1' },
      select: { id: true, category: true },
    });
    expect(prisma.sizeRecommendation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { createdAt: range, outfitItem: { catalogItem: { vendorId: 'ven_1' } } },
      }),
    );
  });

  it('files events under the category of their item and hides a thin month', async () => {
    const { service } = setup({
      groups: [grouped('item_1', 'IMPRESSION', 'u1', 40), grouped('item_1', 'CLICK', 'u1', 3)],
    });
    const result = await service.forVendor('ven_1');
    expect(result.totals).toEqual({ suppressed: true }); // one person made all of it
    expect(result.topCategories).toEqual([{ suppressed: true, category: 'TOP' }]);
  });

  it('shows a month with enough people and carries no user reference', async () => {
    const groups = Array.from({ length: 25 }, (_, i) =>
      grouped('item_1', 'IMPRESSION', `secret_${i}`, 2),
    );
    const { service } = setup({ groups });
    const result = await service.forVendor('ven_1');
    expect(result.totals).toEqual({
      suppressed: false,
      impressions: 50,
      clicks: 0,
      clickThroughRate: 0,
    });
    expect(JSON.stringify(result)).not.toContain('secret_');
  });

  it('skips events whose item is gone', async () => {
    const groups = Array.from({ length: 25 }, (_, i) =>
      grouped('deleted_item', 'IMPRESSION', `u${i}`),
    );
    const { service } = setup({ groups });
    expect((await service.forVendor('ven_1')).totals).toEqual({ suppressed: true });
  });

  it('takes sizes from the recommendations of the vendor’s items, one person per outfit owner', async () => {
    const sizes = Array.from({ length: 20 }, (_, i) => ({
      recommendedSize: 'M',
      outfitItem: { outfit: { userId: `u${i}` } },
    }));
    const { service } = setup({ sizes });
    expect((await service.forVendor('ven_1')).sizeDistribution).toEqual([
      { suppressed: false, size: 'M', share: 100 },
    ]);
  });
});
