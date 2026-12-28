import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogEventsService, EVENT_DEDUPE_WINDOW_MS } from '../catalog-events.service';

interface Setup {
  item?: { id: string; vendorId: string } | null;
  membership?: { vendorId: string } | null;
  repeat?: { id: string } | null;
}

function setup({
  item = { id: 'item_1', vendorId: 'ven_1' },
  membership = null,
  repeat = null,
}: Setup = {}) {
  const create = vi.fn((args: unknown) => ({ op: 'create', args }));
  const update = vi.fn((args: unknown) => ({ op: 'update', args }));
  const prisma = {
    catalogItem: { findFirst: vi.fn(async () => item), update },
    vendorMember: { findUnique: vi.fn(async () => membership) },
    catalogEvent: { findFirst: vi.fn(async () => repeat), create },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
  return { prisma, service: new CatalogEventsService(prisma as never), create, update };
}

describe('CatalogEventsService.track', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
    return () => vi.useRealTimers();
  });

  it('records an impression with the vendor from the item and the user from the caller', async () => {
    const { service, create, prisma } = setup();
    await service.track('user_1', {
      catalogItemId: 'item_1',
      type: 'IMPRESSION',
      context: { occasion: 'CASUAL_OUTING', source: 'RECOMMENDATION' },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        catalogItemId: 'item_1',
        vendorId: 'ven_1',
        type: 'IMPRESSION',
        userId: 'user_1',
        context: { occasion: 'CASUAL_OUTING', source: 'RECOMMENDATION' },
      },
      select: { id: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('leaves the context out when none is sent', async () => {
    const { service, create } = setup();
    await service.track('user_1', { catalogItemId: 'item_1', type: 'IMPRESSION' });
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty('data.context');
  });

  it('records a click and moves the item counter in the same transaction', async () => {
    const { service, prisma, update } = setup();
    await service.track('user_1', { catalogItemId: 'item_1', type: 'CLICK' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'item_1' },
      data: { clickCount: { increment: 1 } },
      select: { id: true },
    });
  });

  it('only looks at active items of active vendors', async () => {
    const { service, prisma } = setup();
    await service.track('user_1', { catalogItemId: 'item_1', type: 'IMPRESSION' });
    expect(prisma.catalogItem.findFirst).toHaveBeenCalledWith({
      where: { id: 'item_1', isActive: true, vendor: { isActive: true } },
      select: { id: true, vendorId: true },
    });
  });

  it('ignores an unknown or switched-off item without saying so', async () => {
    const { service, create } = setup({ item: null });
    await expect(
      service.track('user_1', { catalogItemId: 'nope', type: 'CLICK' }),
    ).resolves.toBeUndefined();
    expect(create).not.toHaveBeenCalled();
  });

  it("does not count the vendor's own staff", async () => {
    const { service, create } = setup({ membership: { vendorId: 'ven_1' } });
    await service.track('staff_1', { catalogItemId: 'item_1', type: 'IMPRESSION' });
    expect(create).not.toHaveBeenCalled();
  });

  it('counts a member of another vendor as a shopper', async () => {
    const { service, create } = setup({ membership: { vendorId: 'ven_2' } });
    await service.track('rival_1', { catalogItemId: 'item_1', type: 'IMPRESSION' });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('counts a repeat of the same event inside the window once', async () => {
    const { service, create, prisma } = setup({ repeat: { id: 'evt_0' } });
    await service.track('user_1', { catalogItemId: 'item_1', type: 'CLICK' });
    expect(create).not.toHaveBeenCalled();
    expect(prisma.catalogEvent.findFirst).toHaveBeenCalledWith({
      where: {
        catalogItemId: 'item_1',
        userId: 'user_1',
        type: 'CLICK',
        occurredAt: { gte: new Date(Date.now() - EVENT_DEDUPE_WINDOW_MS) },
      },
      select: { id: true },
    });
  });
});
