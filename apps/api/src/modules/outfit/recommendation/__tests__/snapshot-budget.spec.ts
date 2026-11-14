import { describe, expect, it } from 'vitest';
import { takeGarmentsWithinBudget } from '../snapshot-budget';

const REST = { garments: [] as unknown[], n: 1 };
const bytesOf = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));

describe('takeGarmentsWithinBudget', () => {
  it('keeps every garment when the whole payload fits', () => {
    const garments = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const full = { ...REST, garments };
    expect(takeGarmentsWithinBudget(REST, garments, bytesOf(full))).toEqual(garments);
  });

  it('stops at the first garment that would not fit and keeps the order of the ones before it', () => {
    const garments = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const twoFit = bytesOf({ ...REST, garments: garments.slice(0, 2) });
    expect(takeGarmentsWithinBudget(REST, garments, twoFit)).toEqual(garments.slice(0, 2));
    expect(takeGarmentsWithinBudget(REST, garments, twoFit - 1)).toEqual(garments.slice(0, 1));
  });

  it('does not skip a large garment to fit a smaller one after it', () => {
    const garments = [{ id: 'a' }, { id: 'b'.repeat(500) }, { id: 'c' }];
    const budget = bytesOf({ ...REST, garments: [garments[0], garments[2]] });
    expect(takeGarmentsWithinBudget(REST, garments, budget)).toEqual([garments[0]]);
  });

  it('returns no garment when the rest of the payload is already over budget', () => {
    expect(takeGarmentsWithinBudget(REST, [{ id: 'a' }], bytesOf(REST) - 1)).toEqual([]);
  });

  it('counts bytes, not characters', () => {
    const garments = [{ id: 'é'.repeat(50) }];
    const asciiSized = bytesOf({ ...REST, garments: [{ id: 'e'.repeat(50) }] });
    expect(takeGarmentsWithinBudget(REST, garments, asciiSized)).toEqual([]);
  });
});
