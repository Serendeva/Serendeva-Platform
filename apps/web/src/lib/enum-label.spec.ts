import { describe, expect, it } from 'vitest';
import { enumLabel } from './enum-label';

describe('enumLabel', () => {
  it('turns API enum values into sentence case', () => {
    expect(enumLabel('TOP')).toBe('Top');
    expect(enumLabel('ACTIVEWEAR')).toBe('Activewear');
    expect(enumLabel('SMART_CASUAL')).toBe('Smart casual');
  });
});
