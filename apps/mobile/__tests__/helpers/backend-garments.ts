import { updateGarmentSchema } from '@serendeva/types';
import type { Garment } from '../../src/features/wardrobe/types';
import { fail, ok, type FakeResponse } from './http';

/** What the garment update reads and changes in the fake backend's state. */
export interface GarmentsWorld {
  garments: Garment[];
}

/**
 * `PATCH /wardrobe/garments/:id` as the API does it (`UpdateGarmentDto` is `updateGarmentSchema`
 * run by the global `ZodValidationPipe`): the body must satisfy the shared update rules (name 1-120
 * characters, a real category and style, nothing cleared to null); a field the schema does not
 * know is stripped and ignored, not refused. `season` is accepted but the response has nowhere to
 * show it (GarmentResponse has no season), so it is dropped.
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
  const { season: _season, ...fields } = input.data;
  const updated: Garment = { ...garment, ...fields };
  world.garments = world.garments.map(g => (g.id === garment.id ? updated : g));
  return ok(updated);
}
