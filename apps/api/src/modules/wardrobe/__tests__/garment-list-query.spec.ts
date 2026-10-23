import { describe, expect, it, vi } from 'vitest';
import type { ListGarmentsQuery } from '@serendeva/types';
import { WardrobeService } from '../wardrobe.service';
import { buildGarmentOrderBy } from '../garment-order.util';
import { escapeLikeTerm } from '../garment-search.util';

const BASE: ListGarmentsQuery = { page: 1, pageSize: 20, sort: 'createdAt', order: 'desc' };

function makeService(): {
  service: WardrobeService;
  findMany: ReturnType<typeof vi.fn>;
  count: ReturnType<typeof vi.fn>;
} {
  const findMany = vi.fn(async () => []);
  const count = vi.fn(async () => 0);
  const prisma = { garment: { findMany, count } };
  return {
    service: new WardrobeService(prisma as never, {} as never, {} as never),
    findMany,
    count,
  };
}

describe('buildGarmentOrderBy', () => {
  it.each([
    ['createdAt', 'desc', [{ createdAt: 'desc' }, { id: 'asc' }]],
    ['createdAt', 'asc', [{ createdAt: 'asc' }, { id: 'asc' }]],
    ['wearCount', 'desc', [{ wearCount: 'desc' }, { id: 'asc' }]],
    ['wearCount', 'asc', [{ wearCount: 'asc' }, { id: 'asc' }]],
  ] as const)('orders by %s %s with an id tie-break', (sort, order, expected) => {
    expect(buildGarmentOrderBy(sort, order)).toEqual(expected);
  });

  // lastWornAt: NULL (never worn) sorts as the smallest value, first when ascending and last when
  // descending, which is the opposite of Postgres' default in both directions. name: unnamed
  // garments always go to the end, so an A-Z list does not open with a block of blanks.
  it.each([
    ['lastWornAt', 'desc', [{ lastWornAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }]],
    ['lastWornAt', 'asc', [{ lastWornAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }]],
    ['name', 'desc', [{ name: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }]],
    ['name', 'asc', [{ name: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]],
  ] as const)('places NULL explicitly when ordering by %s %s', (sort, order, expected) => {
    expect(buildGarmentOrderBy(sort, order)).toEqual(expected);
  });
});

describe('WardrobeService.listGarments search and sort', () => {
  it('searches the name case-insensitively, scoped to the caller', async () => {
    const { service, findMany } = makeService();
    await service.listGarments('usr_1', { ...BASE, search: 'Shirt' });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'usr_1',
          name: { contains: 'Shirt', mode: 'insensitive' },
        },
      }),
    );
  });

  it('counts with exactly the same filter as the page query', async () => {
    const { service, findMany, count } = makeService();
    await service.listGarments('usr_1', { ...BASE, search: '50%', category: 'TOP' });
    const [[pageArgs]] = findMany.mock.calls as unknown as [[{ where: unknown }]];
    expect(count).toHaveBeenCalledWith({ where: pageArgs.where });
  });

  it('leaves the name out of the filter when there is no search', async () => {
    const { service, findMany } = makeService();
    await service.listGarments('usr_1', BASE);
    const [[args]] = findMany.mock.calls as unknown as [[{ where: Record<string, unknown> }]];
    expect(args.where).not.toHaveProperty('name');
  });

  it('escapes LIKE wildcards in the term (Prisma passes them through unescaped)', async () => {
    const { service, findMany } = makeService();
    await service.listGarments('usr_1', { ...BASE, search: '100%_\\' });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          name: { contains: '100\\%\\_\\\\', mode: 'insensitive' },
        }),
      }),
    );
  });

  it('applies the requested sort, order and page window', async () => {
    const { service, findMany } = makeService();
    await service.listGarments('usr_1', {
      ...BASE,
      sort: 'wearCount',
      order: 'asc',
      page: 3,
      pageSize: 10,
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ wearCount: 'asc' }, { id: 'asc' }],
        skip: 20,
        take: 10,
      }),
    );
  });
});

describe('escapeLikeTerm', () => {
  it.each([
    ['plain', 'plain'],
    ['50%', '50\\%'],
    ['a_b', 'a\\_b'],
    ['back\\slash', 'back\\\\slash'],
    ['%_\\', '\\%\\_\\\\'],
    ["it's; --", "it's; --"],
  ])('turns %j into %j', (term, expected) => {
    expect(escapeLikeTerm(term)).toBe(expected);
  });
});
