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
      apiKeyCreatedAt: new Date('2026-12-22T10:00:00.000Z'),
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
      apiKeyCreatedAt: '2026-12-22T10:00:00.000Z',
    });
  });

  it('says null when the vendor has no key', () => {
    const row: VendorRow = {
      id: 'v1',
      name: 'Atelier',
      slug: 'atelier',
      logoUrl: null,
      websiteUrl: null,
      contactEmail: 'hi@atelier.example',
      isVerified: false,
      isActive: true,
      apiKeyCreatedAt: null,
    };

    expect(VendorResponseDto.from(row).apiKeyCreatedAt).toBeNull();
  });
});
