/**
 * What the Garment detail screen shows where the design has a field the API does not provide yet
 * (DESIGN_SYSTEM.md §7.7). They say "not recorded" instead of inventing a value for someone's real
 * garment. Wire each to its field when `GarmentResponse` gets it, or remove it, by the release
 * candidate (2026-12-11); each is listed in the PROGRESS placeholder ledger.
 */
export const GARMENT_PLACEHOLDERS = {
  // placeholder: GarmentResponse has no fabric field
  fabric: 'Not recorded yet',
  // placeholder: GarmentResponse has no createdAt field
  added: 'Not recorded yet',
  // placeholder: GarmentResponse has no season field
  season: 'Season not set',
} as const;
