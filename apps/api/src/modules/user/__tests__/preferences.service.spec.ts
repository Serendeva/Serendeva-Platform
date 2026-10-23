import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { PreferencesService } from '../preferences.service';

interface Row {
  userId: string;
  key: string;
  value: unknown;
  updatedAt: Date;
}

/** An in-memory UserPreference table behind the Prisma calls the service makes. */
function makeDeps(seed: Row[] = []) {
  const rows = [...seed];
  let clock = 0;
  const tick = (): Date => new Date(Date.UTC(2026, 9, 23, 8, 0, ++clock));
  const ops: string[] = [];
  const prisma = {
    userPreference: {
      findMany: vi.fn(async ({ where }: { where: { userId: string; key: { in: string[] } } }) =>
        rows.filter((r) => r.userId === where.userId && where.key.in.includes(r.key)),
      ),
      upsert: vi.fn(
        (args: {
          where: { userId_key: { userId: string; key: string } };
          create: { value: unknown };
          update: { value: unknown };
        }) => {
          ops.push(`upsert:${args.where.userId_key.key}`);
          return (async () => {
            const { userId, key } = args.where.userId_key;
            const found = rows.find((r) => r.userId === userId && r.key === key);
            if (found) {
              found.value = args.update.value;
              found.updatedAt = tick();
            } else rows.push({ userId, key, value: args.create.value, updatedAt: tick() });
          })();
        },
      ),
      deleteMany: vi.fn((args: { where: { userId: string; key: string } }) => {
        ops.push(`delete:${args.where.key}`);
        return (async () => {
          const at = rows.findIndex(
            (r) => r.userId === args.where.userId && r.key === args.where.key,
          );
          if (at >= 0) rows.splice(at, 1);
        })();
      }),
    },
    $transaction: vi.fn(async (operations: Promise<unknown>[]) => {
      await Promise.all(operations);
    }),
  };
  const service = new PreferencesService(prisma as unknown as PrismaService);
  return { service, prisma, rows, ops };
}

const ME = 'u_me';
const row = (key: string, value: unknown, userId = ME): Row => ({
  userId,
  key,
  value,
  updatedAt: new Date('2026-10-01T10:00:00.000Z'),
});

describe('PreferencesService.get', () => {
  it('returns empty lists and a null updatedAt when nothing is stored', async () => {
    const { service } = makeDeps();
    await expect(service.get(ME)).resolves.toEqual({
      preferredStyles: [],
      dislikedColors: [],
      updatedAt: null,
    });
  });

  it('reads only the two known keys of the caller', async () => {
    const { service, prisma } = makeDeps([row('preferred_styles', ['CASUAL'])]);
    await service.get(ME);
    expect(prisma.userPreference.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: ME, key: { in: ['preferred_styles', 'disliked_colors'] } },
      }),
    );
  });

  it('returns stored lists with the latest updatedAt of the two rows', async () => {
    const newer = row('disliked_colors', ['#FF0000']);
    newer.updatedAt = new Date('2026-10-05T10:00:00.000Z');
    const { service } = makeDeps([row('preferred_styles', ['SPORTY', 'CASUAL']), newer]);
    await expect(service.get(ME)).resolves.toEqual({
      preferredStyles: ['SPORTY', 'CASUAL'],
      dislikedColors: ['#FF0000'],
      updatedAt: '2026-10-05T10:00:00.000Z',
    });
  });

  it('shows a stored value that is not in the expected shape as an empty list', async () => {
    const { service } = makeDeps([row('preferred_styles', 'CASUAL'), row('disliked_colors', [1])]);
    const res = await service.get(ME);
    expect(res.preferredStyles).toEqual([]);
    expect(res.dislikedColors).toEqual([]);
  });

  it("never returns another user's rows", async () => {
    const { service } = makeDeps([row('preferred_styles', ['FORMAL'], 'u_other')]);
    expect((await service.get(ME)).preferredStyles).toEqual([]);
  });
});

describe('PreferencesService.update', () => {
  it('stores the given lists and returns the stored state', async () => {
    const { service, rows } = makeDeps();
    const res = await service.update(ME, {
      preferredStyles: ['SMART_CASUAL'],
      dislikedColors: ['#FF0000'],
    });
    expect(res).toMatchObject({
      preferredStyles: ['SMART_CASUAL'],
      dislikedColors: ['#FF0000'],
    });
    expect(res.updatedAt).not.toBeNull();
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['preferred_styles', ['SMART_CASUAL']],
      ['disliked_colors', ['#FF0000']],
    ]);
  });

  it('replaces a list wholesale and leaves the other list alone', async () => {
    const { service, rows } = makeDeps([
      row('preferred_styles', ['CASUAL', 'SPORTY']),
      row('disliked_colors', ['#111111']),
    ]);
    const res = await service.update(ME, { preferredStyles: ['FORMAL'] });
    expect(res.preferredStyles).toEqual(['FORMAL']);
    expect(res.dislikedColors).toEqual(['#111111']);
    expect(rows.find((r) => r.key === 'disliked_colors')?.value).toEqual(['#111111']);
  });

  it('deletes the row when an empty list is sent, and leaves the other list alone', async () => {
    const { service, rows } = makeDeps([
      row('preferred_styles', ['CASUAL']),
      row('disliked_colors', ['#111111']),
    ]);
    const res = await service.update(ME, { preferredStyles: [] });
    expect(res.preferredStyles).toEqual([]);
    expect(res.dislikedColors).toEqual(['#111111']);
    expect(rows.map((r) => r.key)).toEqual(['disliked_colors']);
  });

  it('does not touch a list that is not in the input', async () => {
    const { service, ops } = makeDeps();
    await service.update(ME, { dislikedColors: ['#222222'] });
    expect(ops).toEqual(['upsert:disliked_colors']);
  });

  it('writes both lists in one transaction', async () => {
    const { service, prisma } = makeDeps();
    await service.update(ME, { preferredStyles: ['CASUAL'], dislikedColors: [] });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const operations = prisma.$transaction.mock.calls[0]?.[0] as unknown[];
    expect(operations).toHaveLength(2);
  });

  it("only ever writes the caller's rows", async () => {
    const { service, prisma } = makeDeps([row('preferred_styles', ['FORMAL'], 'u_other')]);
    await service.update(ME, { preferredStyles: [], dislikedColors: ['#333333'] });
    for (const call of prisma.userPreference.deleteMany.mock.calls) {
      expect(call[0].where.userId).toBe(ME);
    }
    for (const call of prisma.userPreference.upsert.mock.calls) {
      expect(call[0].where.userId_key.userId).toBe(ME);
    }
  });
});
