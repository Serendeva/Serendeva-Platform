import {
  buildPaginationMeta,
  listGarmentsQuerySchema,
  updateGarmentSchema,
  type ListGarmentsQuery,
  type Season,
} from '@serendeva/types';
import type { Garment } from '../../src/features/wardrobe/types';
import { fail, ok, type FakeResponse } from './http';

/** What the garment update reads and changes in the fake backend's state. */
export interface GarmentsWorld {
  /** Newest first: a new garment is put in front, so the position stands in for `createdAt`. */
  garments: Garment[];
  /**
   * Each garment's seasons. `GarmentResponse` carries none (the API stores them and takes them as
   * a filter), so the fake keeps them beside the garments.
   */
  seasons?: Map<string, readonly Season[]>;
}

/** Seasons for the seeded garments, so the season filter has something to narrow. */
export const SEED_SEASONS: Readonly<Record<string, readonly Season[]>> = {
  gar_oxford: ['SPRING', 'AUTUMN'],
  gar_linen: ['SUMMER'],
  gar_tee: ['ALL_SEASON'],
  gar_jeans: ['ALL_SEASON'],
  gar_trousers: ['AUTUMN', 'WINTER'],
  gar_dress: ['SPRING', 'SUMMER'],
  gar_coat: ['WINTER'],
  gar_blazer: ['AUTUMN', 'SPRING'],
  gar_sneakers: ['ALL_SEASON'],
  gar_derby: ['AUTUMN', 'WINTER'],
  gar_scarf: ['WINTER'],
  gar_shorts: ['SUMMER'],
};

/** The query parameters as `listGarmentsQuerySchema` reads them: a repeated one becomes a list, which it refuses. */
function queryObject(query: URLSearchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(query.keys())) {
    const values = query.getAll(key);
    out[key] = values.length > 1 ? values : values[0];
  }
  return out;
}

function compareBy(
  sort: ListGarmentsQuery['sort'],
  order: ListGarmentsQuery['order'],
  position: (garment: Garment) => number,
) {
  const sign = order === 'asc' ? 1 : -1;
  return (a: Garment, b: Garment): number => {
    let result = 0;
    switch (sort) {
      case 'createdAt':
        // Index 0 is the newest, so a higher position is older.
        result = position(b) - position(a);
        break;
      case 'wearCount':
        result = a.wearCount - b.wearCount;
        break;
      case 'lastWornAt': {
        // A garment never worn counts as the oldest: first ascending, last descending.
        const at = (g: Garment): number =>
          g.lastWornAt ? new Date(g.lastWornAt).getTime() : -Infinity;
        result = at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1;
        break;
      }
      case 'name':
        // Unnamed garments are last in either direction.
        if (a.name === null || b.name === null) {
          if (a.name === b.name) return a.id < b.id ? -1 : 1;
          return a.name === null ? 1 : -1;
        }
        result = a.name === b.name ? 0 : a.name < b.name ? -1 : 1;
        break;
    }
    // Garments that tie on the sort key keep one fixed order: by id.
    return result * sign || (a.id < b.id ? -1 : 1);
  };
}

/**
 * `GET /wardrobe/garments` as the API does it: the query is read by the shared
 * `listGarmentsQuerySchema` (so an empty, blank, over-long or repeated `search`, an unknown
 * `sort`, or a bad page is a 400), the filters combine, `search` is a case-insensitive "contains"
 * on the name in which `%` and `_` are ordinary characters and an unnamed garment never matches,
 * and `total` counts the matches only.
 */
export function listGarments(
  world: GarmentsWorld,
  query: URLSearchParams,
): FakeResponse {
  const parsed = listGarmentsQuerySchema.safeParse(queryObject(query));
  if (!parsed.success)
    return fail(400, 'VALIDATION_ERROR', 'Validation failed');
  const { category, style, season, isFavorite, search, sort, order } =
    parsed.data;
  const { page, pageSize } = parsed.data;
  const term = search?.toLowerCase();

  const matching = world.garments
    .filter(
      g =>
        (!category || g.category === category) &&
        (!style || g.style === style) &&
        (!season || world.seasons?.get(g.id)?.includes(season) === true) &&
        (isFavorite === undefined || g.isFavorite === isFavorite) &&
        (term === undefined ||
          (g.name !== null && g.name.toLowerCase().includes(term))),
    )
    .sort(
      compareBy(sort, order, g => world.garments.findIndex(o => o.id === g.id)),
    );
  const items = matching.slice((page - 1) * pageSize, page * pageSize);
  return ok(items, {
    pagination: buildPaginationMeta(page, pageSize, matching.length),
  });
}

/**
 * `PATCH /wardrobe/garments/:id` as the API does it (`UpdateGarmentDto` is `updateGarmentSchema`
 * run by the global `ZodValidationPipe`): the body must satisfy the shared update rules (name 1-120
 * characters, a real category and style, nothing cleared to null); a field the schema does not
 * know is stripped and ignored, not refused. `season` is stored beside the garment (the response
 * has nowhere to show it: GarmentResponse has no season).
 */
export function patchGarment(
  world: GarmentsWorld,
  garment: Garment,
  body: unknown,
): FakeResponse {
  const input = updateGarmentSchema.safeParse(body);
  if (!input.success) {
    return fail(400, 'VALIDATION_ERROR', 'Validation failed');
  }
  const { season, ...fields } = input.data;
  if (season) world.seasons?.set(garment.id, season);
  const updated: Garment = { ...garment, ...fields };
  world.garments = world.garments.map(g => (g.id === garment.id ? updated : g));
  return ok(updated);
}
