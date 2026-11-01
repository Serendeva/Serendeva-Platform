import {
  GARMENT_CATEGORY,
  GARMENT_STYLE,
  type GarmentCategory,
  type GarmentStatus,
  type GarmentStyle,
} from '@serendeva/types';
import { lightColours } from '../../../design-system';
import type { Garment } from '../types';

/** Display order of the category tabs, with the wording people use for each. */
export const CATEGORY_LABELS: Readonly<Record<GarmentCategory, string>> = {
  [GARMENT_CATEGORY.TOP]: 'Tops',
  [GARMENT_CATEGORY.BOTTOM]: 'Bottoms',
  [GARMENT_CATEGORY.DRESS]: 'Dresses',
  [GARMENT_CATEGORY.OUTERWEAR]: 'Outerwear',
  [GARMENT_CATEGORY.FOOTWEAR]: 'Footwear',
  [GARMENT_CATEGORY.ACCESSORY]: 'Accessories',
  [GARMENT_CATEGORY.INNERWEAR]: 'Innerwear',
  [GARMENT_CATEGORY.ACTIVEWEAR]: 'Activewear',
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as GarmentCategory[];

export const STYLE_LABELS: Readonly<Record<GarmentStyle, string>> = {
  [GARMENT_STYLE.CASUAL]: 'Casual',
  [GARMENT_STYLE.FORMAL]: 'Formal',
  [GARMENT_STYLE.SMART_CASUAL]: 'Smart casual',
  [GARMENT_STYLE.SPORTY]: 'Sporty',
  [GARMENT_STYLE.TRADITIONAL]: 'Traditional',
  [GARMENT_STYLE.STREETWEAR]: 'Streetwear',
  [GARMENT_STYLE.BOHEMIAN]: 'Bohemian',
  [GARMENT_STYLE.VINTAGE]: 'Vintage',
};

export const STYLES = Object.keys(STYLE_LABELS) as GarmentStyle[];

/** What to say about a garment that is not ready yet. READY needs no comment. */
export const STATUS_LABELS: Readonly<Record<GarmentStatus, string | null>> = {
  UPLOADING: 'Uploading',
  PROCESSING: 'Analysing',
  READY: null,
  FAILED: 'Failed',
};

export function garmentName(garment: Pick<Garment, 'name'>): string {
  return garment.name ?? 'Untitled item';
}

export function categoryLabel(category: GarmentCategory | null): string {
  return category ? CATEGORY_LABELS[category] : 'Uncategorised';
}

export function wearSummary(wearCount: number): string {
  if (wearCount === 0) return 'Not worn yet';
  return wearCount === 1 ? 'Worn once' : `Worn ${wearCount} times`;
}

export function formatDate(value: string | Date | null): string {
  if (!value) return 'Never';
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Black or white, whichever reads better on the given `#RRGGBB` background. The background is a
 * garment's own colour, which does not change with the theme, so neither does this: it must not
 * follow the theme's `text`, which is light in dark mode.
 */
export function readableTextOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
  // Perceived brightness (ITU-R BT.601).
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
    ? lightColours.text
    : lightColours.surface;
}

/** The category as a single thing, for sentences like "Your top is ready." */
export const CATEGORY_NOUNS: Readonly<Record<GarmentCategory, string>> = {
  [GARMENT_CATEGORY.TOP]: 'top',
  [GARMENT_CATEGORY.BOTTOM]: 'bottom',
  [GARMENT_CATEGORY.DRESS]: 'dress',
  [GARMENT_CATEGORY.OUTERWEAR]: 'outerwear',
  [GARMENT_CATEGORY.FOOTWEAR]: 'footwear',
  [GARMENT_CATEGORY.ACCESSORY]: 'accessory',
  [GARMENT_CATEGORY.INNERWEAR]: 'innerwear',
  [GARMENT_CATEGORY.ACTIVEWEAR]: 'activewear',
};

export function categoryNoun(category: GarmentCategory | null): string {
  return category ? CATEGORY_NOUNS[category] : 'item';
}
