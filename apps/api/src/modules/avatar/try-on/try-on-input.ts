import { createHash } from 'node:crypto';
import type { AvatarRenderTryOnData, TryOnOutput, TryOnPose } from '@serendeva/types';

type ContractItem = AvatarRenderTryOnData['items'][number];

interface Asset3D {
  readonly meshKey: string;
  readonly textureKey: string | null;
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
    readonly asset3D: Asset3D | null;
  } | null;
  readonly catalogItem: { readonly asset3D: Asset3D | null } | null;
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

/** An item is renderable only if it brings an asset the worker can use and the caller may use it. */
function toContractItem(item: TryOnOutfitItemSource, userId: string): ContractItem | null {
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
      ...base,
      processedImageKey: garment.processedImageKey,
      meshKey: garment.asset3D?.meshKey ?? null,
      textureKey: garment.asset3D?.textureKey ?? null,
    };
  }

  const asset = item.catalogItem?.asset3D;
  if (!asset) return null;
  return { ...base, processedImageKey: null, meshKey: asset.meshKey, textureKey: asset.textureKey };
}

export function buildTryOnInput(source: TryOnSource): TryOnInput {
  const items = source.outfit.items
    .map((item) => toContractItem(item, source.userId))
    .filter((item): item is ContractItem => item !== null);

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
        avatarProcessedAt: source.avatar.processedAt?.toISOString() ?? null,
      }),
    )
    .digest('hex');

  return { data, contentHash };
}
