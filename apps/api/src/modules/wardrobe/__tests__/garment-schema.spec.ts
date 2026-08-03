import { describe, expect, it } from 'vitest';
import { createGarmentSchema, garmentFilterSchema } from '@serendeva/types';

// Regression test for the isFavorite boolean-coercion bug: `z.coerce.boolean()` treats
// ANY non-empty string as truthy (`Boolean("false") === true` in JS), so
// `GET /wardrobe/garments?isFavorite=false` used to silently return favorites-ONLY --
// the opposite of what was asked. `booleanish` (packages/types/src/garment.ts) must map
// the string forms explicitly instead of relying on JS truthiness coercion.
describe('garment isFavorite boolean handling', () => {
  describe('garmentFilterSchema (GET /wardrobe/garments?isFavorite=...)', () => {
    it('parses the string "false" to boolean false, NOT true', () => {
      expect(garmentFilterSchema.parse({ isFavorite: 'false' }).isFavorite).toBe(false);
    });

    it('parses the string "true" to boolean true', () => {
      expect(garmentFilterSchema.parse({ isFavorite: 'true' }).isFavorite).toBe(true);
    });

    it('parses "0"/"1" as false/true', () => {
      expect(garmentFilterSchema.parse({ isFavorite: '0' }).isFavorite).toBe(false);
      expect(garmentFilterSchema.parse({ isFavorite: '1' }).isFavorite).toBe(true);
    });

    it('accepts a real boolean unchanged', () => {
      expect(garmentFilterSchema.parse({ isFavorite: false }).isFavorite).toBe(false);
      expect(garmentFilterSchema.parse({ isFavorite: true }).isFavorite).toBe(true);
    });

    it('leaves isFavorite undefined when omitted (no default filter applied)', () => {
      expect(garmentFilterSchema.parse({}).isFavorite).toBeUndefined();
    });

    it('rejects a nonsense string instead of truthy-coercing it', () => {
      expect(() => garmentFilterSchema.parse({ isFavorite: 'yes' })).toThrow();
    });
  });

  describe('createGarmentSchema (POST /wardrobe/garments multipart body)', () => {
    it('accepts a real boolean true (JSON body / already-coerced multipart field)', () => {
      expect(createGarmentSchema.parse({ isFavorite: true }).isFavorite).toBe(true);
    });

    it('accepts the multipart string form "true" instead of 400ing', () => {
      expect(createGarmentSchema.parse({ isFavorite: 'true' }).isFavorite).toBe(true);
    });

    it('accepts the multipart string form "false" and does NOT invert it to true', () => {
      expect(createGarmentSchema.parse({ isFavorite: 'false' }).isFavorite).toBe(false);
    });
  });
});
