/** TanStack Query key factory — one place so invalidation stays consistent. */
export const queryKeys = {
  auth: {
    me: () => ['auth', 'me'] as const,
  },
  wardrobe: {
    all: () => ['wardrobe'] as const,
    list: (filter?: Record<string, unknown>) => ['wardrobe', 'list', filter ?? {}] as const,
    detail: (id: string) => ['wardrobe', 'detail', id] as const,
    stats: () => ['wardrobe', 'stats'] as const,
    /** Closet insights; under `all()`, so every wardrobe change refreshes them too. */
    analysis: () => ['wardrobe', 'analysis'] as const,
  },
  outfits: {
    all: () => ['outfits'] as const,
    list: () => ['outfits', 'list'] as const,
  },
  avatar: {
    me: () => ['avatar', 'me'] as const,
  },
  tryOn: {
    all: () => ['try-on'] as const,
    /** Where a queued render stands, by the job that is making it. */
    job: (jobId: string) => ['try-on', 'job', jobId] as const,
  },
  calendar: {
    all: () => ['calendar'] as const,
    events: (range: { from: string; to: string }) => ['calendar', 'events', range] as const,
    event: (eventId: string) => ['calendar', 'event', eventId] as const,
    /** The planned outfits (schedule entries) dated within `range`, inclusive. */
    schedule: (range: { from: string; to: string }) => ['calendar', 'schedule', range] as const,
    google: () => ['calendar', 'google'] as const,
  },
  vendor: {
    /** The caller's vendor profile. Never holds an API key: the key lives only in the create answer. */
    me: () => ['vendor', 'me'] as const,
    catalog: {
      all: () => ['vendor', 'catalog'] as const,
      lists: () => ['vendor', 'catalog', 'list'] as const,
      list: (query: { readonly page: number; readonly pageSize: number }) =>
        ['vendor', 'catalog', 'list', query] as const,
      item: (id: string) => ['vendor', 'catalog', 'item', id] as const,
    },
    /** One month of aggregates, `YYYY-MM`. */
    analytics: (period: string) => ['vendor', 'analytics', period] as const,
  },
} as const;
