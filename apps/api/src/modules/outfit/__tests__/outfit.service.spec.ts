import { Prisma } from '@serendeva/database';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { StorageService } from '../../../infrastructure/storage/storage.service';
import { GarmentNotFoundException } from '../../wardrobe/exceptions/wardrobe.exceptions';
import {
  GarmentNotReadyException,
  OutfitLimitExceededException,
  OutfitNotFoundException,
} from '../exceptions/outfit.exceptions';
import type { OutfitRow, OutfitViewService } from '../outfit-view.service';
import { OutfitService } from '../outfit.service';

const USER = 'u_1';
const NOW = new Date('2026-10-18T12:00:00.000Z');
const ROW = { id: 'o_1' } as unknown as OutfitRow;

function garment(id: string, overrides: Record<string, unknown> = {}) {
  return { id, status: 'READY', category: 'TOP', ...overrides };
}

function makeDeps(opts: { garments?: unknown[]; outfitCount?: number; found?: boolean } = {}) {
  const prisma = {
    outfit: {
      count: vi.fn(async (_args: unknown) => opts.outfitCount ?? 0),
      create: vi.fn(async (_args: unknown) => ROW),
      findFirst: vi.fn(async (_args: unknown) => (opts.found === false ? null : ROW)),
      findMany: vi.fn(async (_args: unknown) => [ROW]),
      deleteMany: vi.fn(async (_args: unknown) => ({ count: 1 })),
      updateMany: vi.fn(async (_args: unknown) => ({ count: opts.found === false ? 0 : 1 })),
    },
    garment: {
      findMany: vi.fn(async (_args: unknown) => opts.garments ?? [garment('g_1'), garment('g_2')]),
    },
  };
  const storage = { deletePrefix: vi.fn(async (_prefix: string) => undefined) };
  const view = {
    toResponse: vi.fn(async (r: OutfitRow) => ({ id: r.id })),
    toResponses: vi.fn(async (rows: OutfitRow[]) => rows.map((r) => ({ id: r.id }))),
  };
  const service = new OutfitService(
    prisma as unknown as PrismaService,
    storage as unknown as StorageService,
    view as unknown as OutfitViewService,
  );
  return { prisma, storage, view, service };
}

describe('OutfitService.create', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('looks the garments up by id AND owner', async () => {
    const { service, prisma } = makeDeps();
    await service.create(USER, { garmentIds: ['g_1', 'g_2'] });
    expect(prisma.garment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['g_1', 'g_2'] }, userId: USER } }),
    );
  });

  it("404s GARMENT_NOT_FOUND when any garment is missing or not the caller's, creating nothing", async () => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1')] });
    await expect(service.create(USER, { garmentIds: ['g_1', 'g_other'] })).rejects.toBeInstanceOf(
      GarmentNotFoundException,
    );
    expect(prisma.outfit.create).not.toHaveBeenCalled();
  });

  it.each([
    ['still processing', { status: 'PROCESSING' }],
    ['failed', { status: 'FAILED' }],
    ['uploading', { status: 'UPLOADING' }],
    ['READY but without a category', { category: null }],
  ])('409s GARMENT_NOT_READY when a garment is %s, creating nothing', async (_label, override) => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1'), garment('g_2', override)] });
    await expect(service.create(USER, { garmentIds: ['g_1', 'g_2'] })).rejects.toBeInstanceOf(
      GarmentNotReadyException,
    );
    expect(prisma.outfit.create).not.toHaveBeenCalled();
  });

  it('400s OUTFIT_LIMIT_EXCEEDED at 500 outfits, before any garment lookup', async () => {
    const { service, prisma } = makeDeps({ outfitCount: 500 });
    await expect(service.create(USER, { garmentIds: ['g_1'] })).rejects.toBeInstanceOf(
      OutfitLimitExceededException,
    );
    // Unsaved AI suggestions are disposable and must not use up the user's 500-outfit allowance.
    expect(prisma.outfit.count).toHaveBeenCalledWith({
      where: { userId: USER, OR: [{ isGenerated: false }, { isSaved: true }] },
    });
    expect(prisma.garment.findMany).not.toHaveBeenCalled();
  });

  it('allows the 500th outfit (cap is exclusive of the new one)', async () => {
    const { service, prisma } = makeDeps({ outfitCount: 499, garments: [garment('g_1')] });
    await service.create(USER, { garmentIds: ['g_1'] });
    expect(prisma.outfit.create).toHaveBeenCalled();
  });

  it('creates one atomic nested write: server-owned fields, items in request order with rising createdAt', async () => {
    const { service, prisma } = makeDeps({
      garments: [garment('g_2', { category: 'BOTTOM' }), garment('g_1', { category: 'TOP' })],
    });
    await service.create(USER, { garmentIds: ['g_1', 'g_2'], name: 'Look', occasion: 'WORK' });
    const arg = prisma.outfit.create.mock.calls[0]?.[0] as unknown as {
      data: Record<string, unknown> & { items: { create: Array<Record<string, unknown>> } };
    };
    expect(arg.data).toMatchObject({
      userId: USER,
      name: 'Look',
      occasion: 'WORK',
      source: 'WARDROBE',
      isGenerated: false,
      isSaved: true,
    });
    expect(arg.data.items.create).toEqual([
      { garmentId: 'g_1', category: 'TOP', createdAt: new Date(NOW.getTime()) },
      { garmentId: 'g_2', category: 'BOTTOM', createdAt: new Date(NOW.getTime() + 1) },
    ]);
  });

  it('stores null name/occasion when omitted', async () => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1')] });
    await service.create(USER, { garmentIds: ['g_1'] });
    const arg = prisma.outfit.create.mock.calls[0]?.[0] as unknown as {
      data: Record<string, unknown>;
    };
    expect(arg.data.name).toBeNull();
    expect(arg.data.occasion).toBeNull();
  });

  it('maps a foreign-key violation (garment deleted mid-request) to GARMENT_NOT_FOUND', async () => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1')] });
    prisma.outfit.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'test' }),
    );
    await expect(service.create(USER, { garmentIds: ['g_1'] })).rejects.toBeInstanceOf(
      GarmentNotFoundException,
    );
  });

  it('also maps the raw driver-adapter foreign-key form to GARMENT_NOT_FOUND', async () => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1')] });
    prisma.outfit.create.mockRejectedValueOnce(
      Object.assign(new Error('fk'), {
        name: 'DriverAdapterError',
        cause: { kind: 'ForeignKeyConstraintViolation', originalCode: '23503' },
      }),
    );
    await expect(service.create(USER, { garmentIds: ['g_1'] })).rejects.toBeInstanceOf(
      GarmentNotFoundException,
    );
  });

  it('rethrows unexpected database errors', async () => {
    const { service, prisma } = makeDeps({ garments: [garment('g_1')] });
    const boom = new Error('db down');
    prisma.outfit.create.mockRejectedValueOnce(boom);
    await expect(service.create(USER, { garmentIds: ['g_1'] })).rejects.toBe(boom);
  });

  it('returns the shaped response', async () => {
    const { service, view } = makeDeps({ garments: [garment('g_1')] });
    expect(await service.create(USER, { garmentIds: ['g_1'] })).toEqual({ id: 'o_1' });
    expect(view.toResponse).toHaveBeenCalledWith(ROW);
  });
});

describe('OutfitService.get', () => {
  it('looks up by id AND owner', async () => {
    const { service, prisma } = makeDeps();
    await service.get(USER, 'o_1');
    expect(prisma.outfit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o_1', userId: USER } }),
    );
  });

  it('404s OUTFIT_NOT_FOUND for a missing or foreign outfit', async () => {
    const { service } = makeDeps({ found: false });
    await expect(service.get(USER, 'x')).rejects.toBeInstanceOf(OutfitNotFoundException);
  });

  it('orders items deterministically (createdAt, id)', async () => {
    const { service, prisma } = makeDeps();
    await service.get(USER, 'o_1');
    const arg = prisma.outfit.findFirst.mock.calls[0]?.[0] as unknown as {
      select: { items: { orderBy: unknown } };
    };
    expect(arg.select.items.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
  });
});

describe('OutfitService.list', () => {
  const whereOf = (call: unknown): Record<string, unknown> =>
    (call as { where: Record<string, unknown> }).where;

  it('always scopes by the caller and applies filters', async () => {
    const { service, prisma } = makeDeps();
    await service.list(USER, { page: 1, pageSize: 20, occasion: 'WORK', isSaved: false });
    expect(whereOf(prisma.outfit.findMany.mock.calls[0]?.[0])).toEqual({
      userId: USER,
      occasion: 'WORK',
      isSaved: false,
    });
  });

  it('applies no filters when none are given', async () => {
    const { service, prisma } = makeDeps();
    await service.list(USER, { page: 1, pageSize: 20 });
    expect(whereOf(prisma.outfit.findMany.mock.calls[0]?.[0])).toEqual({ userId: USER });
  });

  it('orders newest first with a stable tie-break, paginates, and counts with the same where', async () => {
    const { service, prisma } = makeDeps();
    prisma.outfit.count.mockResolvedValueOnce(45);
    const result = await service.list(USER, { page: 3, pageSize: 10 });
    expect(prisma.outfit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 20,
        take: 10,
      }),
    );
    expect(prisma.outfit.count).toHaveBeenCalledWith({ where: { userId: USER } });
    expect(result.meta).toEqual({ page: 3, pageSize: 10, total: 45, totalPages: 5 });
    expect(result.items).toEqual([{ id: 'o_1' }]);
  });
});

describe('OutfitService.remove', () => {
  it("404s without touching storage when the outfit is not the caller's", async () => {
    const { service, storage, prisma } = makeDeps({ found: false });
    await expect(service.remove(USER, 'o_x')).rejects.toBeInstanceOf(OutfitNotFoundException);
    expect(storage.deletePrefix).not.toHaveBeenCalled();
    expect(prisma.outfit.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes the outfit's R2 folder BEFORE the row (DATA_LIFECYCLE §5)", async () => {
    const { service, storage, prisma } = makeDeps();
    await service.remove(USER, 'o_1');
    expect(storage.deletePrefix).toHaveBeenCalledWith(`users/${USER}/outfits/o_1/`);
    expect(prisma.outfit.deleteMany).toHaveBeenCalledWith({ where: { id: 'o_1', userId: USER } });
    expect(storage.deletePrefix.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      prisma.outfit.deleteMany.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('sweeps the folder again after the row is gone, catching a render uploaded in between', async () => {
    const { service, storage, prisma } = makeDeps();
    await service.remove(USER, 'o_1');
    expect(storage.deletePrefix).toHaveBeenCalledTimes(2);
    expect(storage.deletePrefix).toHaveBeenNthCalledWith(2, `users/${USER}/outfits/o_1/`);
    expect(storage.deletePrefix.mock.invocationCallOrder[1] ?? 0).toBeGreaterThan(
      prisma.outfit.deleteMany.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('does not fail the delete if only the second sweep fails (the row is already gone)', async () => {
    const { service, storage } = makeDeps();
    storage.deletePrefix
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('r2 down'));
    await expect(service.remove(USER, 'o_1')).resolves.toBeUndefined();
  });

  it('keeps the row (so the delete can be retried) if storage cleanup fails', async () => {
    const { service, storage, prisma } = makeDeps();
    storage.deletePrefix.mockRejectedValueOnce(new Error('r2 down'));
    await expect(service.remove(USER, 'o_1')).rejects.toThrow('r2 down');
    expect(prisma.outfit.deleteMany).not.toHaveBeenCalled();
  });
});

describe('OutfitService.save', () => {
  /** What the service reads first: is this outfit mine, already kept, an AI suggestion? */
  type State = { isSaved: boolean; isGenerated: boolean };
  const SUGGESTION: State = { isSaved: false, isGenerated: true };

  function deps(state: State | null = SUGGESTION, opts: { outfitCount?: number } = {}) {
    const d = makeDeps(opts);
    d.prisma.outfit.findFirst.mockResolvedValueOnce(state as never);
    return d;
  }

  it("keeps only the caller's own suggestion and returns it", async () => {
    const { service, prisma } = deps();
    await expect(service.save(USER, 'o_1')).resolves.toEqual({ id: 'o_1' });
    expect(prisma.outfit.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'o_1', userId: USER },
      select: { isSaved: true, isGenerated: true },
    });
    expect(prisma.outfit.updateMany).toHaveBeenCalledWith({
      where: { id: 'o_1', userId: USER },
      data: { isSaved: true },
    });
  });

  it('counts the allowance exactly like create does (kept and hand-made outfits only)', async () => {
    const { service, prisma } = deps();
    await service.save(USER, 'o_1');
    expect(prisma.outfit.count).toHaveBeenCalledWith({
      where: { userId: USER, OR: [{ isGenerated: false }, { isSaved: true }] },
    });
  });

  it('keeps a suggestion while the user is one below the 500-outfit allowance', async () => {
    const { service } = deps(SUGGESTION, { outfitCount: 499 });
    await expect(service.save(USER, 'o_1')).resolves.toEqual({ id: 'o_1' });
  });

  it('refuses OUTFIT_LIMIT_EXCEEDED at 500 outfits, and keeps nothing', async () => {
    const { service, prisma } = deps(SUGGESTION, { outfitCount: 500 });
    await expect(service.save(USER, 'o_1')).rejects.toBeInstanceOf(OutfitLimitExceededException);
    expect(prisma.outfit.updateMany).not.toHaveBeenCalled();
  });

  it('answers an already kept outfit even when the user is over the allowance (saving twice is never an error)', async () => {
    const { service, prisma } = deps({ isSaved: true, isGenerated: true }, { outfitCount: 600 });
    await expect(service.save(USER, 'o_1')).resolves.toEqual({ id: 'o_1' });
    expect(prisma.outfit.count).not.toHaveBeenCalled();
    expect(prisma.outfit.updateMany).not.toHaveBeenCalled();
  });

  it('never refuses an outfit that already counts toward the allowance (a hand-made one)', async () => {
    const { service, prisma } = deps({ isSaved: false, isGenerated: false }, { outfitCount: 500 });
    await expect(service.save(USER, 'o_1')).resolves.toEqual({ id: 'o_1' });
    expect(prisma.outfit.count).not.toHaveBeenCalled();
  });

  it("404s OUTFIT_NOT_FOUND for another user's or an unknown outfit, before counting anything", async () => {
    const { service, prisma } = deps(null);
    await expect(service.save(USER, 'o_x')).rejects.toBeInstanceOf(OutfitNotFoundException);
    expect(prisma.outfit.count).not.toHaveBeenCalled();
    expect(prisma.outfit.updateMany).not.toHaveBeenCalled();
  });

  it('404s if the outfit was deleted between the check and the update', async () => {
    const { service, prisma } = deps();
    prisma.outfit.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.save(USER, 'o_1')).rejects.toBeInstanceOf(OutfitNotFoundException);
  });
});
