import { z } from 'zod';

/**
 * A real boolean OR the exact string/numeric-string forms a query string or
 * multipart field can carry, mapped explicitly. Deliberately NOT `z.coerce.boolean()`:
 * `Boolean("false") === true` in JS, so that coercion silently inverts `isFavorite=false`
 * (see PROGRESS.md's 2026-08 wardrobe fix wave). Any other string is left to fail
 * validation rather than being truthy-coerced.
 */
export const booleanish = z.union([
  z.boolean(),
  z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
]);
