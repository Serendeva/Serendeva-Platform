import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WardrobeService } from '../wardrobe.service';

const NOW = new Date('2026-10-23T12:00:00.000Z');
const CUTOFF = new Date('2026-09-23T12:00:00.000Z'); // exactly 30 days before NOW

interface Fixture {
  statusRows: Array<{ status: string; _count: { _all: number } }>;
  favorite: number;
  worn: number;
  neverWorn: number;
  categoryRows: Array<{ category: string | null; _count: { _all: number } }>;
  styleRows: Array<{ style: string | null; _count: { _all: number } }>;
  mostWorn: Array<Record<string, unknown>>;
  forgotten: Array<Record<string, unknown>>;
}

function makeDeps(fixture: Fixture) {
  const count = vi.fn(async (args: { where: Record<string, unknown> }) => {
    if ('isFavorite' in args.where) return fixture.favorite;
    if ('lastWornAt' in args.where) return fixture.worn;
    if ('wearCount' in args.where) return fixture.neverWorn;
    throw new Error(`unexpected count ${JSON.stringify(args)}`);
  });
  const groupBy = vi.fn(async (args: { by: string[]; where: Record<string, unknown> }) => {
    if (args.by[0] === 'status') return fixture.statusRows;
    if (args.by[0] === 'category') return fixture.categoryRows;
    if (args.by[0] === 'style') return fixture.styleRows;
    throw new Error(`unexpected groupBy ${JSON.stringify(args)}`);
  });
  const findMany = vi.fn(async (args: { take: number; where: Record<string, unknown> }) =>
    args.take === 5 ? fixture.mostWorn : fixture.forgotten,
  );
  const garment = { count, groupBy, findMany };
  const $transaction = vi.fn(
    async (run: (tx: { garment: typeof garment }) => Promise<unknown>, _options?: unknown) =>
      run({ garment }),
  );
  return { prisma: { garment, $transaction }, count, groupBy, findMany, $transaction };
}

const EMPTY: Fixture = {
  statusRows: [],
  favorite: 0,
  worn: 0,
  neverWorn: 0,
  categoryRows: [],
  styleRows: [],
  mostWorn: [],
  forgotten: [],
};

const garment = (id: string): Record<string, unknown> => ({ id, name: id, wearCount: 1 });

describe('WardrobeService.getAnalysis', () => {
  let fixture: Fixture;
  beforeEach(() => {
    fixture = { ...EMPTY };
  });

  it('returns zeros and empty collections for an empty closet', async () => {
    const { prisma } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    expect(await service.getAnalysis('usr_1', NOW)).toEqual({
      totalCount: 0,
      readyCount: 0,
      favoriteCount: 0,
      wornLast30Days: 0,
      neverWornCount: 0,
      unwornForDays30: 0,
      byCategory: {},
      byStyle: {},
      mostWorn: [],
      forgotten: [],
    });
  });

  it('counts every status in totalCount but only READY in readyCount', async () => {
    fixture.statusRows = [
      { status: 'READY', _count: { _all: 4 } },
      { status: 'PROCESSING', _count: { _all: 2 } },
      { status: 'FAILED', _count: { _all: 1 } },
    ];
    const { prisma } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    const result = await service.getAnalysis('usr_1', NOW);
    expect(result.totalCount).toBe(7);
    expect(result.readyCount).toBe(4);
  });

  it('derives unwornForDays30 as readyCount - wornLast30Days so the two always add up', async () => {
    fixture.statusRows = [{ status: 'READY', _count: { _all: 10 } }];
    fixture.worn = 3;
    fixture.neverWorn = 2;
    fixture.favorite = 4;
    const { prisma } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    const result = await service.getAnalysis('usr_1', NOW);
    expect(result).toMatchObject({
      wornLast30Days: 3,
      unwornForDays30: 7,
      neverWornCount: 2,
      favoriteCount: 4,
    });
    expect(result.wornLast30Days + result.unwornForDays30).toBe(result.readyCount);
  });

  it('puts garments with no category or style in their own bucket', async () => {
    fixture.categoryRows = [
      { category: 'TOP', _count: { _all: 3 } },
      { category: null, _count: { _all: 2 } },
    ];
    fixture.styleRows = [
      { style: 'CASUAL', _count: { _all: 1 } },
      { style: null, _count: { _all: 4 } },
    ];
    const { prisma } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    const result = await service.getAnalysis('usr_1', NOW);
    expect(result.byCategory).toEqual({ TOP: 3, UNCATEGORIZED: 2 });
    expect(result.byStyle).toEqual({ CASUAL: 1, UNSTYLED: 4 });
  });

  it('returns the garment rows from the two list queries', async () => {
    fixture.mostWorn = [garment('a'), garment('b')];
    fixture.forgotten = [garment('c')];
    const { prisma } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    const result = await service.getAnalysis('usr_1', NOW);
    expect(result.mostWorn.map((g) => g.id)).toEqual(['a', 'b']);
    expect(result.forgotten.map((g) => g.id)).toEqual(['c']);
  });

  it('runs a fixed 8 queries in one repeatable-read transaction (no per-garment queries)', async () => {
    fixture.mostWorn = Array.from({ length: 5 }, (_, i) => garment(`m${i}`));
    fixture.forgotten = Array.from({ length: 10 }, (_, i) => garment(`f${i}`));
    const { prisma, count, groupBy, findMany, $transaction } = makeDeps(fixture);
    const service = new WardrobeService(prisma as never, {} as never, {} as never);
    await service.getAnalysis('usr_1', NOW);
    expect($transaction).toHaveBeenCalledTimes(1);
    expect($transaction.mock.calls[0]?.[1]).toEqual({ isolationLevel: 'RepeatableRead' });
    expect(count.mock.calls.length + groupBy.mock.calls.length + findMany.mock.calls.length).toBe(
      8,
    );
  });

  describe('scoping', () => {
    it('limits every query to the caller, and every query but the status split to READY', async () => {
      const { prisma, count, groupBy, findMany } = makeDeps(fixture);
      const service = new WardrobeService(prisma as never, {} as never, {} as never);
      await service.getAnalysis('usr_1', NOW);

      const wheres = [
        ...count.mock.calls.map(([a]) => a.where),
        ...findMany.mock.calls.map(([a]) => a.where),
        ...groupBy.mock.calls.map(([a]) => a.where),
      ];
      expect(wheres).toHaveLength(8);
      for (const where of wheres) expect(where).toMatchObject({ userId: 'usr_1' });

      const statusSplit = groupBy.mock.calls.find(([a]) => a.by[0] === 'status');
      expect(statusSplit?.[0].where).toEqual({
        userId: 'usr_1',
      });
      const readyScoped = wheres.filter((w) => w.status === 'READY');
      expect(readyScoped).toHaveLength(7);
    });
  });

  describe('the 30-day window', () => {
    it('counts a garment as worn when lastWornAt is at or after now - 30 days', async () => {
      const { prisma, count } = makeDeps(fixture);
      const service = new WardrobeService(prisma as never, {} as never, {} as never);
      await service.getAnalysis('usr_1', NOW);
      const wornCall = count.mock.calls.find(([a]) => 'lastWornAt' in a.where);
      expect(wornCall?.[0].where).toEqual({
        userId: 'usr_1',
        status: 'READY',
        lastWornAt: { gte: CUTOFF },
      });
    });

    it('uses the injected clock, falling back to the real one', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      try {
        const { prisma, count } = makeDeps(fixture);
        const service = new WardrobeService(prisma as never, {} as never, {} as never);
        await service.getAnalysis('usr_1');
        const wornCall = count.mock.calls.find(([a]) => 'lastWornAt' in a.where);
        expect(wornCall?.[0].where).toMatchObject({ lastWornAt: { gte: CUTOFF } });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('never worn', () => {
    it('counts READY garments with a wearCount of 0', async () => {
      const { prisma, count } = makeDeps(fixture);
      const service = new WardrobeService(prisma as never, {} as never, {} as never);
      await service.getAnalysis('usr_1', NOW);
      const call = count.mock.calls.find(([a]) => 'wearCount' in a.where);
      expect(call?.[0].where).toEqual({ userId: 'usr_1', status: 'READY', wearCount: 0 });
    });
  });

  describe('mostWorn', () => {
    it('takes 5 worn garments, most worn first, then most recent, then id', async () => {
      const { prisma, findMany } = makeDeps(fixture);
      const service = new WardrobeService(prisma as never, {} as never, {} as never);
      await service.getAnalysis('usr_1', NOW);
      const call = findMany.mock.calls.find(([a]) => a.take === 5)?.[0] as unknown as Record<
        string,
        unknown
      >;
      expect(call.where).toEqual({ userId: 'usr_1', status: 'READY', wearCount: { gt: 0 } });
      expect(call.orderBy).toEqual([
        { wearCount: 'desc' },
        { lastWornAt: { sort: 'desc', nulls: 'last' } },
        { id: 'asc' },
      ]);
      expect(call.select).toBeDefined();
    });
  });

  describe('forgotten', () => {
    it('takes 10 READY garments never worn or not worn since the cutoff, never-worn first, oldest first', async () => {
      const { prisma, findMany } = makeDeps(fixture);
      const service = new WardrobeService(prisma as never, {} as never, {} as never);
      await service.getAnalysis('usr_1', NOW);
      const call = findMany.mock.calls.find(([a]) => a.take === 10)?.[0] as unknown as Record<
        string,
        unknown
      >;
      expect(call.where).toEqual({
        userId: 'usr_1',
        status: 'READY',
        OR: [{ lastWornAt: null }, { lastWornAt: { lt: CUTOFF } }],
      });
      expect(call.orderBy).toEqual([
        { lastWornAt: { sort: 'asc', nulls: 'first' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ]);
      expect(call.select).toBeDefined();
    });
  });
});
