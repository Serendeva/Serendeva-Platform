import type { Garment } from '@serendeva/database';

/** Output shaping for `Garment` rows -- mints signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6); never persists a URL. */
export class GarmentResponseDto {
  static async from(
    garment: Garment,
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
