import { Prisma } from '@serendeva/database';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { OutfitNotFoundException } from '../exceptions/outfit.exceptions';
import { OutfitWearService } from '../outfit-wear.service';

const USER = 'u_1';
const NOW = new Date('2026-10-20T15:30:00.000Z');
const DAY_START = new Date('2026-10-20T00:00:00.000Z');
const NEXT_DAY = new Date('2026-10-21T00:00:00.000Z');

const ENTRY = {
  id: 'h_1',
  outfitId: 'o_1',
  wornAt: NOW,
  rating: 4,
  notes: 'nice',
};

const uniqueViolation = (): Prisma.PrismaClientKnownRequestError =>
  new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });

function make(
  opts: {
    outfit?: { id: string; items: Array<{ garmentId: string | null }> } | null;
    createError?: Error;
    existing?: typeof ENTRY | null;
  } = {},
) {
  const tx = {
    outfitHistory: {
      create: vi.fn(async (_a: unknown) => {
        if (opts.createError) throw opts.createError;
        return ENTRY;
      }),
    },
    garment: { updateMany: vi.fn(async (_a: unknown) => ({ count: 2 })) },
  };
  const prisma = {
    outfit: {
      findFirst: vi.fn(async (_a: unknown) =>
        opts.outfit === undefined
          ? { id: 'o_1', items: [{ garmentId: 'g_1' }, { garmentId: 'g_2' }] }
          : opts.outfit,
      ),
    },
    outfitHistory: {
      findFirst: vi.fn(async (_a: unknown) =>
        opts.existing === undefined ? ENTRY : opts.existing,
      ),
    },
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const service = new OutfitWearService(prisma as unknown as PrismaService);
  return { prisma, tx, service };
}

describe('OutfitWearService.wear', () => {
  it("404s for another user's or an unknown outfit, touching nothing", async () => {
    const { service, prisma } = make({ outfit: null });
    await expect(service.wear(USER, 'o_x', {}, NOW)).rejects.toBeInstanceOf(
      OutfitNotFoundException,
    );
    expect(prisma.outfit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o_x', userId: USER } }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("records the wear and bumps the outfit's own garments in one transaction", async () => {
    const { service, tx, prisma } = make();

    const result = await service.wear(USER, 'o_1', { rating: 4, notes: 'nice' }, NOW);

    expect(result).toEqual({
      created: true,
      entry: { id: 'h_1', outfitId: 'o_1', wornAt: NOW.toISOString(), rating: 4, notes: 'nice' },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.outfitHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: USER, outfitId: 'o_1', wornAt: NOW, rating: 4, notes: 'nice' },
      }),
    );
    expect(tx.garment.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['g_1', 'g_2'] }, userId: USER },
      data: { wearCount: { increment: 1 }, lastWornAt: NOW },
    });
  });

  it('stores no rating or notes when none are given', async () => {
    const { service, tx } = make();
    await service.wear(USER, 'o_1', {}, NOW);
    expect(tx.outfitHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: USER, outfitId: 'o_1', wornAt: NOW, rating: null, notes: null },
      }),
    );
  });

  it('leaves vendor catalog items alone and skips the garment update when there are none', async () => {
    const mixed = make({
      outfit: { id: 'o_1', items: [{ garmentId: 'g_1' }, { garmentId: null }] },
    });
    await mixed.service.wear(USER, 'o_1', {}, NOW);
    expect(mixed.tx.garment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['g_1'] }, userId: USER } }),
    );

    const catalogOnly = make({ outfit: { id: 'o_1', items: [{ garmentId: null }] } });
    await catalogOnly.service.wear(USER, 'o_1', {}, NOW);
    expect(catalogOnly.tx.garment.updateMany).not.toHaveBeenCalled();
    expect(catalogOnly.tx.outfitHistory.create).toHaveBeenCalledTimes(1);
  });

  it('answers a repeat on the same UTC day with the existing entry, not a second wear', async () => {
    const { service, prisma } = make({ createError: uniqueViolation() });

    const result = await service.wear(USER, 'o_1', { rating: 1 }, NOW);

    expect(result).toEqual({
      created: false,
      entry: { id: 'h_1', outfitId: 'o_1', wornAt: NOW.toISOString(), rating: 4, notes: 'nice' },
    });
    expect(prisma.outfitHistory.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, outfitId: 'o_1', wornAt: { gte: DAY_START, lt: NEXT_DAY } },
      }),
    );
  });

  it('rethrows anything that is not a duplicate-wear violation', async () => {
    const boom = new Error('db down');
    const { service } = make({ createError: boom });
    await expect(service.wear(USER, 'o_1', {}, NOW)).rejects.toBe(boom);
  });

  it('rethrows the violation if the entry it clashed with cannot be found', async () => {
    const dup = uniqueViolation();
    const { service } = make({ createError: dup, existing: null });
    await expect(service.wear(USER, 'o_1', {}, NOW)).rejects.toBe(dup);
  });
});
