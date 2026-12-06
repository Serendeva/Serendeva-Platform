import { describe, expect, it } from 'vitest';
import { VendorResponseDto, type VendorRow } from '../dto/vendor-response.dto';

describe('VendorResponseDto', () => {
  it('copies the public fields only, so a column added to the row cannot leak', () => {
    const row = {
      id: 'v1',
      name: 'Atelier',
      slug: 'atelier',
      logoUrl: null,
      websiteUrl: 'https://atelier.example/',
      contactEmail: 'hi@atelier.example',
      isVerified: false,
      isActive: true,
      apiKeyHash: 'a'.repeat(64),
      members: [{ userId: 'u1' }],
    } satisfies VendorRow & Record<string, unknown>;

    expect(VendorResponseDto.from(row)).toEqual({
      id: 'v1',
      name: 'Atelier',
      slug: 'atelier',
      logoUrl: null,
      websiteUrl: 'https://atelier.example/',
      contactEmail: 'hi@atelier.example',
      isVerified: false,
      isActive: true,
    });
  });
});
