import { describe, expect, it } from 'vitest';
import { slugifyVendorName } from '../vendor-slug';

describe('slugifyVendorName', () => {
  it.each([
    ['Atelier Nine', 'atelier-nine'],
    ['  Séréndeva & Co.  ', 'serendeva-co'],
    ['ÀÉÎÕÜ boutique', 'aeiou-boutique'],
    ['A---B___C', 'a-b-c'],
  ])('turns %j into %j', (name, slug) => {
    expect(slugifyVendorName(name)).toBe(slug);
  });

  it('falls back to "vendor" when nothing usable is left', () => {
    expect(slugifyVendorName('***')).toBe('vendor');
    expect(slugifyVendorName('店舗')).toBe('vendor');
  });

  it('caps the length without leaving a trailing dash', () => {
    const slug = slugifyVendorName(`${'a'.repeat(59)} b${'c'.repeat(40)}`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
  });
});
