import { createZodDto } from 'nestjs-zod';
import {
  createCatalogItemSchema,
  listCatalogQuerySchema,
  patchCatalogItemSchema,
  type CatalogItemResponse,
} from '@serendeva/types';

export class CreateCatalogItemDto extends createZodDto(createCatalogItemSchema) {}
export class PatchCatalogItemDto extends createZodDto(patchCatalogItemSchema) {}
export class ListCatalogQueryDto extends createZodDto(listCatalogQuerySchema) {}

/** The row fields a response needs (`CATALOG_ITEM_SELECT` in the service). */
export interface CatalogItemRow {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly category: CatalogItemResponse['category'];
  readonly style: CatalogItemResponse['style'];
  readonly price: { toFixed(digits: number): string };
  readonly currency: string;
  readonly productUrl: string;
  readonly imageKey: string;
  readonly primaryColor: string | null;
  readonly availableSizes: string[];
  readonly inStock: boolean;
  readonly estimatedDeliveryDays: number | null;
  readonly isActive: boolean;
  readonly asset3D: { readonly id: string } | null;
}

/**
 * Builds the vendor-facing item. The R2 key is signed into a short-lived URL and never returned;
 * money leaves as a two-decimal string. `thumbnailUrl` stays null until `catalog:process` runs
 * (BL-058, deferred).
 */
export async function toCatalogItemResponse(
  row: CatalogItemRow,
  sign: (key: string) => Promise<string>,
): Promise<CatalogItemResponse> {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    style: row.style,
    price: row.price.toFixed(2),
    currency: row.currency,
    productUrl: row.productUrl,
    imageUrl: row.imageKey ? await sign(row.imageKey) : null,
    thumbnailUrl: null,
    primaryColor: row.primaryColor,
    availableSizes: row.availableSizes,
    inStock: row.inStock,
    estimatedDeliveryDays: row.estimatedDeliveryDays,
    isActive: row.isActive,
    has3dAsset: row.asset3D !== null,
  };
}
