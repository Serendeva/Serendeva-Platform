import { ApiClientError } from '@serendeva/api-client';
import type {
  Garment,
  GarmentFilter,
  NewGarment,
  WardrobeStats,
} from '../types';

/**
 * In-memory stand-in for the wardrobe endpoints, used while the screens are built
 * (weeks 3–4). It answers in the API's own shapes, with a delay and with the API's error
 * type, so the screens exercise their real loading/empty/error paths. Replaced by HTTP calls
 * in `wardrobe.api.ts` when the wardrobe is wired to the backend — nothing else imports this.
 */

/** Which situation the mock plays out, so every screen state can be looked at on a device. */
export type MockScenario = 'populated' | 'empty' | 'error' | 'loading';

export const MOCK_SCENARIOS: readonly MockScenario[] = [
  'populated',
  'empty',
  'error',
  'loading',
];

const DEFAULT_LATENCY_MS = 600;

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function ready(
  id: string,
  name: string,
  category: NonNullable<Garment['category']>,
  style: Garment['style'],
  primaryColor: string,
  wearCount: number,
  lastWornDaysAgo: number | null,
  isFavorite = false,
): Garment {
  return {
    id,
    name,
    category,
    style,
    primaryColor,
    // No photos in the mock: cards fall back to a swatch of the garment's colour.
    processedImageUrl: null,
    thumbnailUrl: null,
    wearCount,
    lastWornAt: lastWornDaysAgo === null ? null : daysAgo(lastWornDaysAgo),
    isFavorite,
    status: 'READY',
  };
}

function seed(): Garment[] {
  return [
    // A photo still being analysed: the AI has not named or categorised it yet.
    {
      id: 'gar_processing',
      name: null,
      category: null,
      style: null,
      primaryColor: null,
      processedImageUrl: null,
      thumbnailUrl: null,
      wearCount: 0,
      lastWornAt: null,
      isFavorite: false,
      status: 'PROCESSING',
    },
    ready(
      'gar_oxford',
      'Blue Oxford Shirt',
      'TOP',
      'SMART_CASUAL',
      '#4A90D9',
      12,
      5,
      true,
    ),
    ready('gar_linen', 'White Linen Shirt', 'TOP', 'CASUAL', '#F2F0EB', 7, 12),
    ready('gar_tee', 'Black Crew Tee', 'TOP', 'CASUAL', '#1C1C1C', 21, 1),
    {
      ...ready('gar_polo', 'Striped Polo', 'TOP', 'CASUAL', '#7A8B99', 0, null),
      status: 'FAILED',
    },
    ready(
      'gar_jeans',
      'Indigo Slim Jeans',
      'BOTTOM',
      'CASUAL',
      '#2F3E5C',
      30,
      1,
      true,
    ),
    ready(
      'gar_trousers',
      'Charcoal Trousers',
      'BOTTOM',
      'FORMAL',
      '#3B3B3F',
      9,
      8,
    ),
    ready(
      'gar_dress',
      'Emerald Wrap Dress',
      'DRESS',
      'FORMAL',
      '#1F7A5C',
      3,
      40,
      true,
    ),
    ready(
      'gar_coat',
      'Camel Wool Coat',
      'OUTERWEAR',
      'SMART_CASUAL',
      '#B88A5A',
      5,
      90,
    ),
    ready('gar_blazer', 'Navy Blazer', 'OUTERWEAR', 'FORMAL', '#1F2A44', 6, 8),
    ready(
      'gar_sneakers',
      'White Leather Sneakers',
      'FOOTWEAR',
      'CASUAL',
      '#EDEDED',
      40,
      1,
    ),
    ready(
      'gar_derby',
      'Brown Derby Shoes',
      'FOOTWEAR',
      'FORMAL',
      '#5A3A22',
      4,
      8,
    ),
    ready('gar_scarf', 'Silk Scarf', 'ACCESSORY', null, '#C8A96E', 2, 60),
    ready(
      'gar_shorts',
      'Running Shorts',
      'ACTIVEWEAR',
      'SPORTY',
      '#E4572E',
      15,
      3,
    ),
    // INNERWEAR is deliberately empty, to show the "nothing in this category" state.
  ];
}

let garments: Garment[] = seed();
let scenario: MockScenario = 'populated';
let latencyMs = DEFAULT_LATENCY_MS;
let nextId = 1;

function visible(): Garment[] {
  return scenario === 'empty' ? [] : garments;
}

/** Waits like a network call would, then plays out the current scenario's failure, if any. */
async function respond(): Promise<void> {
  if (scenario === 'loading') await new Promise<never>(() => undefined);
  if (latencyMs > 0)
    await new Promise(resolve => setTimeout(resolve, latencyMs));
  if (scenario === 'error') {
    throw new ApiClientError('NETWORK_ERROR', 'Could not reach the server.', 0);
  }
}

function notFound(): ApiClientError {
  return new ApiClientError(
    'GARMENT_NOT_FOUND',
    "Garment doesn't exist or not owned.",
    404,
  );
}

export const mockWardrobe = {
  async list(filter: GarmentFilter = {}): Promise<Garment[]> {
    await respond();
    return visible().filter(
      garment =>
        (!filter.category || garment.category === filter.category) &&
        (!filter.favoritesOnly || garment.isFavorite),
    );
  },

  async get(id: string): Promise<Garment> {
    await respond();
    const garment = visible().find(g => g.id === id);
    if (!garment) throw notFound();
    return garment;
  },

  async stats(): Promise<WardrobeStats> {
    await respond();
    const byCategory: Partial<
      Record<NonNullable<Garment['category']>, number>
    > = {};
    for (const { category } of visible()) {
      if (category) byCategory[category] = (byCategory[category] ?? 0) + 1;
    }
    return { totalCount: visible().length, byCategory };
  },

  /** Like a real upload: the new garment starts out PROCESSING, at the top of the list. */
  async create(input: NewGarment): Promise<Garment> {
    await respond();
    const garment: Garment = {
      id: `gar_new_${nextId++}`,
      name: input.name,
      category: input.category ?? null,
      style: input.style ?? null,
      primaryColor: null,
      processedImageUrl: null,
      thumbnailUrl: null,
      wearCount: 0,
      lastWornAt: null,
      isFavorite: false,
      status: 'PROCESSING',
    };
    garments = [garment, ...garments];
    return garment;
  },

  async setFavorite(id: string, isFavorite: boolean): Promise<Garment> {
    await respond();
    const existing = garments.find(g => g.id === id);
    if (!existing) throw notFound();
    const updated = { ...existing, isFavorite };
    garments = garments.map(g => (g.id === id ? updated : g));
    return updated;
  },
};

/** Controls for the dev-only state switcher and for tests. Not part of the data API. */
export const mockWardrobeControls = {
  getScenario: (): MockScenario => scenario,
  setScenario(next: MockScenario): void {
    scenario = next;
  },
  setLatency(ms: number): void {
    latencyMs = ms;
  },
  /** Back to the seeded wardrobe and the default scenario. */
  reset(): void {
    garments = seed();
    scenario = 'populated';
    nextId = 1;
  },
};
