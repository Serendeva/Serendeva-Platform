import type { Prisma } from '@serendeva/database';
import type { GarmentSortKey } from '@serendeva/types';

type SortOrder = 'asc' | 'desc';

/**
 * `ORDER BY` for `GET /wardrobe/garments`. Always ends with `id`, so rows that tie on the sort key
 * keep one fixed order and consecutive pages never repeat or skip a row.
 *
 * NULL placement is spelled out because Postgres' default is the reverse of what we want:
 * - `lastWornAt`: never-worn garments count as the oldest, so they come first ascending and last
 *   descending.
 * - `name`: unnamed garments are always last, in either direction.
 */
export function buildGarmentOrderBy(
  sort: GarmentSortKey,
  order: SortOrder,
): Prisma.GarmentOrderByWithRelationInput[] {
  const tieBreak: Prisma.GarmentOrderByWithRelationInput = { id: 'asc' };
  switch (sort) {
    case 'lastWornAt':
      return [{ lastWornAt: { sort: order, nulls: order === 'asc' ? 'first' : 'last' } }, tieBreak];
    case 'name':
      return [{ name: { sort: order, nulls: 'last' } }, tieBreak];
    case 'wearCount':
      return [{ wearCount: order }, tieBreak];
    case 'createdAt':
      return [{ createdAt: order }, tieBreak];
  }
}
