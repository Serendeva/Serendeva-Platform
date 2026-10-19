import type { Prisma } from '@serendeva/database';
import { describe, expect, it, vi } from 'vitest';
import type { JobResultService } from '../../../../infrastructure/queue/job-result.service';
import { OutfitRecommendResultHandler } from '../outfit-recommend-result.handler';

const DB_CATEGORY: Record<string, string> = { g_1: 'TOP', g_2: 'BOTTOM', g_3: 'FOOTWEAR' };

const JOB: { id: string; userId: string | null; entityId: string | null } = {
  id: 'job_1',
  userId: 'u_1',
  entityId: 'DAILY',
};

function outfitOf(
  items: Array<{ garmentId: string | null; catalogItemId?: string | null; category?: string }>,
  extra: Record<string, unknown> = {},
) {
  return {
    matchScore: 82.5,
    occasion: 'WORK',
    source: 'VENDOR', // the worker's claim must not be trusted: closet-only output is WARDROBE
    reasoning: 'Neutral tones for the office',
    items: items.map((i) => ({
      garmentId: i.garmentId,
      catalogItemId: i.catalogItemId ?? null,
      category: i.category ?? 'TOP',
    })),
    ...extra,
  };
}

function setup(owned: string[] = ['g_1', 'g_2', 'g_3']) {
  let n = 0;
  const tx = {
    // Our own record of each garment: its category is authoritative, not the worker's claim.
    garment: {
      findMany: vi.fn(async (_args: unknown) =>
        owned.map((id) => ({ id, category: DB_CATEGORY[id] ?? 'TOP' })),
      ),
    },
    outfit: { create: vi.fn(async (_args: unknown) => ({ id: `o_${++n}` })) },
    processingJob: { update: vi.fn(async (_args: unknown) => ({})) },
  };
  const jobResults = { register: vi.fn() };
  const handler = new OutfitRecommendResultHandler(jobResults as unknown as JobResultService);
  const run = (result: unknown, job = JOB) =>
    handler.onCompleted(tx as unknown as Prisma.TransactionClient, job, result);
  const storedResult = (): unknown =>
    (tx.processingJob.update.mock.calls[0]?.[0] as { data: { result: unknown } }).data.result;
  return { tx, jobResults, handler, run, storedResult };
}

describe('OutfitRecommendResultHandler', () => {
  it('registers itself for outfit:recommend at boot', () => {
    const { handler, jobResults } = setup();
    handler.onModuleInit();
    expect(handler.jobType).toBe('outfit:recommend');
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  it("stores each valid outfit as a generated, unsaved wardrobe outfit owned by the job's user", async () => {
    const { run, tx, storedResult } = setup();
    const result = {
      modelVersion: 'fim-1',
      outfits: [
        outfitOf([{ garmentId: 'g_1' }, { garmentId: 'g_2', category: 'BOTTOM' }]),
        outfitOf([
          { garmentId: 'g_2', category: 'BOTTOM' },
          { garmentId: 'g_3', category: 'FOOTWEAR' },
        ]),
      ],
    };

    const out = await run(result);

    expect(out).toEqual({ entityId: 'DAILY' });
    expect(tx.outfit.create).toHaveBeenCalledTimes(2);
    expect(tx.outfit.create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        userId: 'u_1',
        source: 'WARDROBE',
        occasion: 'WORK',
        matchScore: 82.5,
        isGenerated: true,
        isSaved: false,
        reasoning: 'Neutral tones for the office',
        modelVersion: 'fim-1',
        requestType: 'DAILY',
        items: {
          create: [
            { garmentId: 'g_1', category: 'TOP' },
            { garmentId: 'g_2', category: 'BOTTOM' },
          ],
        },
      },
    });
    expect(storedResult()).toEqual({ outfitIds: ['o_1', 'o_2'], modelVersion: 'fim-1' });
  });

  it("asks only for the job owner's READY garments and drops items that are not theirs", async () => {
    const { run, tx, storedResult } = setup(['g_1', 'g_2']);
    const result = {
      modelVersion: 'fim-1',
      outfits: [
        outfitOf([
          { garmentId: 'g_1' },
          { garmentId: 'g_foreign' },
          { garmentId: 'g_2', category: 'BOTTOM' },
        ]),
      ],
    };

    await run(result);

    expect(tx.garment.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'u_1',
        status: 'READY',
        category: { not: null },
        id: { in: ['g_1', 'g_foreign', 'g_2'] },
      },
      select: { id: true, category: true },
    });
    const items = (
      tx.outfit.create.mock.calls[0]?.[0] as { data: { items: { create: unknown[] } } }
    ).data.items.create;
    expect(items).toEqual([
      { garmentId: 'g_1', category: 'TOP' },
      { garmentId: 'g_2', category: 'BOTTOM' },
    ]);
    expect(storedResult()).toEqual({ outfitIds: ['o_1'], modelVersion: 'fim-1' });
  });

  it('stores the category our database has for a garment, not the one the worker claims', async () => {
    const { run, tx } = setup();
    await run({
      modelVersion: 'fim-1',
      // the worker calls the BOTTOM g_2 a TOP and the FOOTWEAR g_3 an ACCESSORY
      outfits: [
        outfitOf([
          { garmentId: 'g_2', category: 'TOP' },
          { garmentId: 'g_3', category: 'ACCESSORY' },
        ]),
      ],
    });
    const items = (
      tx.outfit.create.mock.calls[0]?.[0] as { data: { items: { create: unknown[] } } }
    ).data.items.create;
    expect(items).toEqual([
      { garmentId: 'g_2', category: 'BOTTOM' },
      { garmentId: 'g_3', category: 'FOOTWEAR' },
    ]);
  });

  it('drops catalog items, repeated garments and outfits left with fewer than two items', async () => {
    const { run, tx, storedResult } = setup();
    const result = {
      modelVersion: 'fim-1',
      outfits: [
        outfitOf([{ garmentId: 'g_1' }, { garmentId: null, catalogItemId: 'c_1' }]), // 1 closet item
        outfitOf([{ garmentId: 'g_1' }, { garmentId: 'g_1' }]), // the same garment twice
        outfitOf([{ garmentId: 'g_1' }, { garmentId: 'g_2', category: 'BOTTOM' }]), // valid
      ],
    };

    await run(result);

    expect(tx.outfit.create).toHaveBeenCalledTimes(1);
    expect(storedResult()).toEqual({ outfitIds: ['o_1'], modelVersion: 'fim-1' });
  });

  it('keeps at most five outfits and clamps the score to 0-100', async () => {
    const { run, tx, storedResult } = setup();
    const many = Array.from({ length: 8 }, (_, i) =>
      outfitOf([{ garmentId: 'g_1' }, { garmentId: 'g_2', category: 'BOTTOM' }], {
        matchScore: i === 0 ? 250 : 50,
      }),
    );

    await run({ modelVersion: 'fim-1', outfits: many });

    expect(tx.outfit.create).toHaveBeenCalledTimes(5);
    expect((storedResult() as { outfitIds: string[] }).outfitIds).toHaveLength(5);
    expect(
      (tx.outfit.create.mock.calls[0]?.[0] as { data: { matchScore: number } }).data.matchScore,
    ).toBe(100);
  });

  it('completes with an empty set, never throws, when the result is not the contracted shape', async () => {
    const { run, tx, storedResult } = setup();

    await expect(run({ outfits: 'nope' })).resolves.toEqual({ entityId: 'DAILY' });

    expect(tx.outfit.create).not.toHaveBeenCalled();
    expect(storedResult()).toEqual({ outfitIds: [], modelVersion: 'unknown' });
  });

  it('completes with an empty set when no outfit survives, and when the job has no owner', async () => {
    const empty = setup();
    await empty.run({
      modelVersion: 'fim-1',
      outfits: [outfitOf([{ garmentId: 'g_foreign' }, { garmentId: 'g_x' }])],
    });
    expect(empty.storedResult()).toEqual({ outfitIds: [], modelVersion: 'fim-1' });

    const ownerless = setup();
    await ownerless.run(
      { modelVersion: 'fim-1', outfits: [outfitOf([{ garmentId: 'g_1' }, { garmentId: 'g_2' }])] },
      { ...JOB, userId: null },
    );
    expect(ownerless.tx.garment.findMany).not.toHaveBeenCalled();
    expect(ownerless.storedResult()).toEqual({ outfitIds: [], modelVersion: 'fim-1' });
  });

  it('creates nothing when a run fails', async () => {
    const { handler, tx } = setup();
    const out = await handler.onFailed(tx as unknown as Prisma.TransactionClient, JOB, {
      code: 'WORKER_FAILED',
      message: 'x',
      retryable: false,
    });
    expect(out).toEqual({ entityId: 'DAILY' });
    expect(tx.outfit.create).not.toHaveBeenCalled();
  });
});
