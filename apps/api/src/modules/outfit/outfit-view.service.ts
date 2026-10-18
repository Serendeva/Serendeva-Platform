import { Injectable } from '@nestjs/common';
import type {
  GarmentCategory,
  GarmentStatus,
  Occasion,
  OutfitItemResponse,
  OutfitResponse,
  OutfitSource,
} from '@serendeva/types';
import { StorageService } from '../../infrastructure/storage/storage.service';

/** The columns `OutfitService` loads; garment keys are signed here and never leave the server. */
export interface OutfitRow {
  readonly id: string;
  readonly name: string | null;
  readonly occasion: Occasion | null;
  readonly source: OutfitSource;
  readonly matchScore: number | null;
  readonly isSaved: boolean;
  readonly isGenerated: boolean;
  readonly previewKey: string | null;
  readonly createdAt: Date;
  readonly items: readonly {
    readonly id: string;
    readonly category: GarmentCategory;
    readonly catalogItemId: string | null;
    readonly garment: {
      readonly id: string;
      readonly name: string | null;
      readonly status: GarmentStatus;
      readonly thumbnailKey: string | null;
      readonly processedImageKey: string | null;
    } | null;
  }[];
}

/** Shapes outfit rows for clients, minting signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6). */
@Injectable()
export class OutfitViewService {
  constructor(private readonly storage: StorageService) {}

  async toResponse(row: OutfitRow): Promise<OutfitResponse> {
    const [previewUrl, items] = await Promise.all([
      this.sign(row.previewKey),
      Promise.all(row.items.map((item) => this.toItem(item))),
    ]);
    return {
      id: row.id,
      name: row.name,
      occasion: row.occasion,
      source: row.source,
      matchScore: row.matchScore,
      isSaved: row.isSaved,
      isGenerated: row.isGenerated,
      previewUrl,
      createdAt: row.createdAt.toISOString(),
      items,
    };
  }

  private async toItem(item: OutfitRow['items'][number]): Promise<OutfitItemResponse> {
    const { garment } = item;
    if (!garment) {
      return {
        id: item.id,
        category: item.category,
        catalogItemId: item.catalogItemId,
        garment: null,
      };
    }
    const [thumbnailUrl, processedImageUrl] = await Promise.all([
      this.sign(garment.thumbnailKey),
      this.sign(garment.processedImageKey),
    ]);
    return {
      id: item.id,
      category: item.category,
      catalogItemId: item.catalogItemId,
      garment: {
        id: garment.id,
        name: garment.name,
        status: garment.status,
        thumbnailUrl,
        processedImageUrl,
      },
    };
  }

  private sign(key: string | null): Promise<string | null> {
    return key ? this.storage.getSignedUrl(key) : Promise.resolve(null);
  }
}
