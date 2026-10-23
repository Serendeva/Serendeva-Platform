import type { Garment } from '@serendeva/database';

/** The columns `GarmentResponseDto.from` reads -- queries that only feed it can `select` just these. */
export const GARMENT_RESPONSE_SELECT = {
  id: true,
  name: true,
  category: true,
  style: true,
  primaryColor: true,
  processedImageKey: true,
  thumbnailKey: true,
  wearCount: true,
  lastWornAt: true,
  isFavorite: true,
  status: true,
} as const;

export type GarmentResponseSource = Pick<Garment, keyof typeof GARMENT_RESPONSE_SELECT>;

/** Output shaping for `Garment` rows -- mints signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6); never persists a URL. */
export class GarmentResponseDto {
  static async from(
    garment: GarmentResponseSource,
    getSignedUrl: (key: string) => Promise<string>,
  ): Promise<Record<string, unknown>> {
    return {
      id: garment.id,
      name: garment.name,
      category: garment.category,
      style: garment.style,
      primaryColor: garment.primaryColor,
      processedImageUrl: garment.processedImageKey
        ? await getSignedUrl(garment.processedImageKey)
        : null,
      thumbnailUrl: garment.thumbnailKey ? await getSignedUrl(garment.thumbnailKey) : null,
      wearCount: garment.wearCount,
      lastWornAt: garment.lastWornAt,
      isFavorite: garment.isFavorite,
      status: garment.status,
    };
  }
}
