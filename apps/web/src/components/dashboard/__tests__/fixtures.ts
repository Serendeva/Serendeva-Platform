import type { GarmentResponse } from '@serendeva/types';
import type { QueryResultLike } from '@/lib/view-state';

/** A React Query result with sensible defaults, so each test states only what differs. */
export function fakeQuery<T>(overrides: Partial<QueryResultLike<T>>): QueryResultLike<T> {
  return {
    status: 'pending',
    fetchStatus: 'fetching',
    data: undefined,
    error: null,
    refetch: () => undefined,
    ...overrides,
  };
}

export function fakeGarment(overrides: Partial<GarmentResponse> = {}): GarmentResponse {
  return {
    id: 'g1',
    name: 'Linen shirt',
    category: 'TOP',
    style: 'CASUAL',
    primaryColor: null,
    processedImageUrl: null,
    thumbnailUrl: null,
    wearCount: 3,
    lastWornAt: null,
    isFavorite: true,
    status: 'READY',
    ...overrides,
  };
}
