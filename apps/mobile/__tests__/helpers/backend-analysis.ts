import {
  ANALYSIS_FORGOTTEN_LIMIT,
  ANALYSIS_MOST_WORN_LIMIT,
  ANALYSIS_UNWORN_DAYS,
  UNCATEGORIZED_BUCKET,
  UNSTYLED_BUCKET,
  type WardrobeAnalysisResponse,
} from '@serendeva/types';
import type { Garment } from '../../src/features/wardrobe/types';
import { ok, type FakeResponse } from './http';

/** What `GET /wardrobe/analysis` reads in the fake backend's state. */
export interface AnalysisWorld {
  /** Newest first: a new garment is put in front, so the position stands in for `createdAt`. */
  garments: Garment[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

const time = (garment: Garment): number | null =>
  garment.lastWornAt ? new Date(garment.lastWornAt).getTime() : null;

/** As the JSON carries it: the response type allows a Date, the analysis schema only text. */
const asJson = (
  garment: Garment,
): WardrobeAnalysisResponse['mostWorn'][number] => ({
  ...garment,
  lastWornAt:
    garment.lastWornAt === null
      ? null
      : new Date(garment.lastWornAt).toISOString(),
});

function tally(keys: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

/**
 * The closet insights as the API computes them, over `garments` as of `now`: only `totalCount`
 * includes garments that are not READY; exactly 30 days ago still counts as worn (`gte`);
 * `mostWorn` is wear count, then most recent wear (never last), then id; `forgotten` is never
 * worn or worn before the cutoff, longest unworn first (never worn before any date), then oldest
 * upload, then id.
 */
export function analyseWardrobe(
  garments: readonly Garment[],
  now: number,
): WardrobeAnalysisResponse {
  const cutoff = now - ANALYSIS_UNWORN_DAYS * DAY_MS;
  const ready = garments.filter(garment => garment.status === 'READY');
  const wornLast30Days = ready.filter(g => (time(g) ?? -Infinity) >= cutoff);
  // Index 0 is the newest, so a larger index is an older upload.
  const uploadOrder = (garment: Garment): number => garments.indexOf(garment);

  return {
    totalCount: garments.length,
    readyCount: ready.length,
    favoriteCount: ready.filter(g => g.isFavorite).length,
    wornLast30Days: wornLast30Days.length,
    neverWornCount: ready.filter(g => g.wearCount === 0).length,
    unwornForDays30: ready.length - wornLast30Days.length,
    byCategory: tally(ready.map(g => g.category ?? UNCATEGORIZED_BUCKET)),
    byStyle: tally(ready.map(g => g.style ?? UNSTYLED_BUCKET)),
    mostWorn: ready
      .filter(g => g.wearCount > 0)
      .sort(
        (a, b) =>
          b.wearCount - a.wearCount ||
          (time(b) ?? -Infinity) - (time(a) ?? -Infinity) ||
          (a.id < b.id ? -1 : 1),
      )
      .slice(0, ANALYSIS_MOST_WORN_LIMIT)
      .map(asJson),
    forgotten: ready
      .filter(g => (time(g) ?? -Infinity) < cutoff)
      .sort(
        (a, b) =>
          (time(a) ?? -Infinity) - (time(b) ?? -Infinity) ||
          uploadOrder(b) - uploadOrder(a) ||
          (a.id < b.id ? -1 : 1),
      )
      .slice(0, ANALYSIS_FORGOTTEN_LIMIT)
      .map(asJson),
  };
}

/** `GET /wardrobe/analysis`; null for any other request, so the main router can go on. */
export function routeAnalysis(
  world: AnalysisWorld,
  method: string,
  path: string,
): FakeResponse | null {
  if (method !== 'GET' || path !== '/wardrobe/analysis') return null;
  return ok(analyseWardrobe(world.garments, Date.now()));
}

/**
 * `POST /outfits/:id/wear` as the API counts it: an outfit is worn once per UTC day, so a repeat
 * (a retry, a double tap, a second device) changes nothing and is told so (`created: false`).
 * Otherwise each garment in it that exists gets one more wear (a catalog piece has none).
 * `worn` remembers which outfits have been worn on which day.
 */
export function wearOutfit(
  worn: Set<string>,
  garments: Garment[],
  outfitId: string,
  garmentIds: readonly string[],
  now: number,
): { readonly garments: Garment[]; readonly created: boolean } {
  const key = `${outfitId}:${new Date(now).toISOString().slice(0, 10)}`;
  if (worn.has(key)) return { garments, created: false };
  worn.add(key);
  return {
    created: true,
    garments: garments.map(garment =>
      garmentIds.includes(garment.id)
        ? {
            ...garment,
            wearCount: garment.wearCount + 1,
            lastWornAt: new Date(now).toISOString(),
          }
        : garment,
    ),
  };
}
