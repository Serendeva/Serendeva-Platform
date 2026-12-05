import type { VendorResponse } from '@serendeva/types';

/**
 * What to select of a `Vendor` row for a response. `apiKeyHash` is deliberately absent: `from` builds the
 * response field by field, so a column added to the table later cannot leak into the API by accident.
 */
export const VENDOR_SELECT = {
  id: true,
  name: true,
  slug: true,
  logoUrl: true,
  websiteUrl: true,
  contactEmail: true,
  isVerified: true,
  isActive: true,
} as const;

export interface VendorRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly logoUrl: string | null;
  readonly websiteUrl: string | null;
  readonly contactEmail: string;
  readonly isVerified: boolean;
  readonly isActive: boolean;
}

export class VendorResponseDto {
  static from(row: VendorRow): VendorResponse {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      logoUrl: row.logoUrl,
      websiteUrl: row.websiteUrl,
      contactEmail: row.contactEmail,
      isVerified: row.isVerified,
      isActive: row.isActive,
    };
  }
}
