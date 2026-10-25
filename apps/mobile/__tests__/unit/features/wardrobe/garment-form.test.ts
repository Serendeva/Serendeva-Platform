import { updateGarmentSchema } from '@serendeva/types';
import { patchGarment } from '../../../helpers/backend-garments';
import { seedGarments } from '../../../helpers/backend';
import type { Garment } from '../../../../src/features/wardrobe/types';
import {
  draftOf,
  garmentChanges,
  nameProblem,
  type GarmentDraft,
} from '../../../../src/features/wardrobe/utils/garmentForm';

const saved: GarmentDraft = {
  name: 'Blue Oxford Shirt',
  category: 'TOP',
  style: 'SMART_CASUAL',
};

describe('garment form', () => {
  describe('draftOf', () => {
    it('starts from what the garment has, an unnamed one with an empty name', () => {
      expect(
        draftOf({ name: 'Navy Blazer', category: 'OUTERWEAR', style: null }),
      ).toEqual({
        name: 'Navy Blazer',
        category: 'OUTERWEAR',
        style: null,
      });
      expect(draftOf({ name: null, category: null, style: null }).name).toBe(
        '',
      );
    });
  });

  describe('garmentChanges', () => {
    it('is empty when nothing differs', () => {
      expect(garmentChanges(saved, saved)).toEqual({});
    });

    it('sends only the fields that differ', () => {
      expect(garmentChanges({ ...saved, name: 'Navy Shirt' }, saved)).toEqual({
        name: 'Navy Shirt',
      });
      expect(
        garmentChanges({ ...saved, category: 'DRESS', style: 'FORMAL' }, saved),
      ).toEqual({ category: 'DRESS', style: 'FORMAL' });
    });

    it('trims the name, and sends nothing when only the spaces changed', () => {
      expect(
        garmentChanges({ ...saved, name: '  Navy Shirt  ' }, saved),
      ).toEqual({
        name: 'Navy Shirt',
      });
      expect(
        garmentChanges({ ...saved, name: '  Blue Oxford Shirt ' }, saved),
      ).toEqual({});
    });

    it('treats a different capital letter as a change', () => {
      expect(
        garmentChanges({ ...saved, name: 'blue oxford shirt' }, saved),
      ).toEqual({ name: 'blue oxford shirt' });
    });

    it('never sends an empty name: a saved name cannot be cleared', () => {
      expect(garmentChanges({ ...saved, name: '   ' }, saved)).toEqual({});
    });

    it('sends nothing for the name of an unnamed item left empty', () => {
      const unnamed = { ...saved, name: '' };
      expect(garmentChanges(unnamed, unnamed)).toEqual({});
      expect(garmentChanges({ ...unnamed, name: ' ' }, unnamed)).toEqual({});
    });

    it('names an unnamed item, and sets a category and style on one with none', () => {
      const bare: GarmentDraft = { name: '', category: null, style: null };
      expect(
        garmentChanges(
          { name: 'Grey Tee', category: 'TOP', style: 'CASUAL' },
          bare,
        ),
      ).toEqual({ name: 'Grey Tee', category: 'TOP', style: 'CASUAL' });
    });

    it('never sends a category or style cleared to none', () => {
      expect(
        garmentChanges({ ...saved, category: null, style: null }, saved),
      ).toEqual({});
    });
  });

  // The API would strip an unknown field, so a stray one would go unnoticed: hold the form to
  // the three it means to send.
  it('only ever produces name, category and style', () => {
    const drafts: GarmentDraft[] = [
      saved,
      { name: ' x ', category: 'DRESS', style: 'FORMAL' },
      { name: '', category: null, style: null },
    ];
    for (const draft of drafts) {
      expect(
        updateGarmentSchema.strict().safeParse(garmentChanges(draft, saved))
          .success,
      ).toBe(true);
    }
  });

  describe('nameProblem', () => {
    it('has none for a name that is kept or changed', () => {
      expect(nameProblem(saved, saved)).toBeUndefined();
      expect(nameProblem({ ...saved, name: 'Navy' }, saved)).toBeUndefined();
    });

    it('says a saved name can be changed but not removed', () => {
      const message = 'A name can’t be removed, only changed.';
      expect(nameProblem({ ...saved, name: '' }, saved)).toBe(message);
      expect(nameProblem({ ...saved, name: '   ' }, saved)).toBe(message);
    });

    it('lets an unnamed item stay unnamed', () => {
      const unnamed = { ...saved, name: '' };
      expect(nameProblem(unnamed, unnamed)).toBeUndefined();
    });

    it('allows 120 characters once trimmed and refuses 121', () => {
      expect(
        nameProblem({ ...saved, name: ` ${'x'.repeat(120)} ` }, saved),
      ).toBeUndefined();
      expect(nameProblem({ ...saved, name: 'x'.repeat(121) }, saved)).toBe(
        'Keep the name under 120 characters.',
      );
    });
  });

  // The fake backend the screens are tested against must refuse what the API refuses, or a
  // test could pass while the real request would fail.
  describe('the fake backend’s update', () => {
    const linen = (garments: Garment[]): Garment => {
      const found = garments.find(g => g.id === 'gar_linen');
      if (!found) throw new Error('the seed has no linen shirt');
      return found;
    };
    const statusOf = (body: unknown): number => {
      const world = { garments: seedGarments() };
      return patchGarment(world, linen(world.garments), body).status;
    };

    it('accepts the three fields the form sends', () => {
      expect(
        statusOf({ name: 'Navy', category: 'DRESS', style: 'FORMAL' }),
      ).toBe(200);
    });

    it.each([
      ['an empty name', { name: '' }],
      ['a name over 120 characters', { name: 'x'.repeat(121) }],
      ['a category cleared to none', { category: null }],
      ['a style cleared to none', { style: null }],
      ['a favourite cleared to none', { isFavorite: null }],
    ])('refuses %s', (_label, body) => {
      expect(statusOf(body)).toBe(400);
    });

    it('ignores a field it does not know, as the API strips it', () => {
      const world = { garments: seedGarments() };

      const response = patchGarment(world, linen(world.garments), {
        name: 'Navy',
        colour: 'red',
      });

      expect(response.status).toBe(200);
      const updated = linen(world.garments);
      expect(updated.name).toBe('Navy');
      expect(updated).not.toHaveProperty('colour');
    });
  });
});
