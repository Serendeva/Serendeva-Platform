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
  readonly reasoning?: string | null;
  readonly modelVersion?: string | null;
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

type Signer = (key: string | null) => Promise<string | null>;

/** Shapes outfit rows for clients, minting signed R2 URLs at read time (DATABASE_SCHEMA.md §3.6). */
@Injectable()
export class OutfitViewService {
  constructor(private readonly storage: StorageService) {}

  toResponse(row: OutfitRow): Promise<OutfitResponse> {
    return this.shape(row, this.signer());
  }

  /** For lists: one signer per call, so a garment worn in many outfits is signed once. */
  async toResponses(rows: readonly OutfitRow[]): Promise<OutfitResponse[]> {
    const sign = this.signer();
    return Promise.all(rows.map((row) => this.shape(row, sign)));
  }

  private async shape(row: OutfitRow, sign: Signer): Promise<OutfitResponse> {
    const [previewUrl, items] = await Promise.all([
      sign(row.previewKey),
      Promise.all(row.items.map((item) => this.toItem(item, sign))),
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
      reasoning: row.reasoning ?? null,
      modelVersion: row.modelVersion ?? null,
      items,
    };
  }

  private async toItem(
    item: OutfitRow['items'][number],
    sign: Signer,
  ): Promise<OutfitItemResponse> {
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
      sign(garment.thumbnailKey),
      sign(garment.processedImageKey),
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

  /** Memoises by key (as promises, so concurrent requests for one key share one signing call). */
  private signer(): Signer {
    const cache = new Map<string, Promise<string>>();
    return (key) => {
      if (!key) return Promise.resolve(null);
      let signed = cache.get(key);
      if (!signed) {
        signed = this.storage.getSignedUrl(key);
        cache.set(key, signed);
      }
      return signed;
    };
  }
}
