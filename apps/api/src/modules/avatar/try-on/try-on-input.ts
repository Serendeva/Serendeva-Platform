import { createHash } from 'node:crypto';
import type { AvatarRenderTryOnData, TryOnOutput, TryOnPose } from '@serendeva/types';

type ContractItem = AvatarRenderTryOnData['items'][number];

interface Asset3D {
  readonly meshKey: string;
  readonly textureKey: string | null;
  /** R2 keys are fixed per entity, so a regenerated asset keeps its key: its version must be hashed. */
  readonly updatedAt: Date;
}

export interface TryOnOutfitItemSource {
  readonly id: string;
  readonly category: ContractItem['category'];
  readonly garmentId: string | null;
  readonly catalogItemId: string | null;
  readonly garment: {
    readonly userId: string;
    readonly status: string;
    readonly processedImageKey: string | null;
    /** Set each time the garment is (re)processed; the processed image key itself does not change. */
    readonly processedAt: Date | null;
    readonly asset3D: Asset3D | null;
  } | null;
  readonly catalogItem: {
    readonly isActive: boolean;
    readonly asset3D: Asset3D | null;
  } | null;
}

export interface TryOnSource {
  readonly userId: string;
  readonly avatar: {
    readonly id: string;
    readonly meshKey: string;
    /** Bumped on every (re)generation; the mesh key itself is stable, so it must be part of the hash. */
    readonly processedAt: Date | null;
  };
  readonly outfit: { readonly id: string; readonly items: readonly TryOnOutfitItemSource[] };
  readonly options: { readonly output: TryOnOutput; readonly pose: TryOnPose };
}

export interface TryOnInput {
  /** `data.items` is empty when nothing in the outfit is renderable. */
  readonly data: AvatarRenderTryOnData;
  /** Identifies exactly what the worker is asked to render; the cache is valid only while it matches. */
  readonly contentHash: string;
}

/** Stable JSON: object keys sorted recursively, array order preserved, `undefined` values dropped. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

interface RenderableItem {
  readonly item: ContractItem;
  /** Part of the content hash only (never sent to the worker): when the item's assets last changed. */
  readonly version: { readonly outfitItemId: string; readonly stamps: readonly (string | null)[] };
}

const iso = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;

/** An item is renderable only if it brings an asset the worker can use and the caller may use it. */
function toRenderable(item: TryOnOutfitItemSource, userId: string): RenderableItem | null {
  const base = {
    outfitItemId: item.id,
    garmentId: item.garmentId,
    catalogItemId: item.catalogItemId,
    category: item.category,
  };

  if (item.garment) {
    const { garment } = item;
    if (garment.userId !== userId || garment.status !== 'READY' || !garment.processedImageKey) {
      return null;
    }
    return {
      item: {
        ...base,
        processedImageKey: garment.processedImageKey,
        meshKey: garment.asset3D?.meshKey ?? null,
        textureKey: garment.asset3D?.textureKey ?? null,
      },
      version: {
        outfitItemId: item.id,
        stamps: [iso(garment.processedAt), iso(garment.asset3D?.updatedAt)],
      },
    };
  }

  const asset = item.catalogItem?.asset3D;
  if (!item.catalogItem?.isActive || !asset) return null;
  return {
    item: {
      ...base,
      processedImageKey: null,
      meshKey: asset.meshKey,
      textureKey: asset.textureKey,
    },
    version: { outfitItemId: item.id, stamps: [iso(asset.updatedAt)] },
  };
}

export function buildTryOnInput(source: TryOnSource): TryOnInput {
  const renderable = source.outfit.items
    .map((item) => toRenderable(item, source.userId))
    .filter((entry): entry is RenderableItem => entry !== null);
  const items = renderable.map((entry) => entry.item);

  const data: AvatarRenderTryOnData = {
    avatarId: source.avatar.id,
    avatarMeshKey: source.avatar.meshKey,
    outfitId: source.outfit.id,
    items,
    options: { output: source.options.output, pose: source.options.pose },
  };

  const contentHash = createHash('sha256')
    .update(
      canonicalJson({
        data,
        avatarProcessedAt: iso(source.avatar.processedAt),
        itemVersions: renderable.map((entry) => entry.version),
      }),
    )
    .digest('hex');

  return { data, contentHash };
}
