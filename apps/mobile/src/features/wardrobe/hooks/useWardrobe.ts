import { queryKeys } from '@serendeva/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { wardrobeApi } from '../api/wardrobe.api';
import type { Garment, GarmentFilter, NewGarment } from '../types';

const statsKey = [...queryKeys.wardrobe.all(), 'stats'] as const;

/** The caller's garments, optionally narrowed to one category and/or favourites. */
export function useGarments(filter: GarmentFilter = {}) {
  return useQuery({
    queryKey: queryKeys.wardrobe.list({ ...filter }),
    queryFn: () => wardrobeApi.list(filter),
  });
}

export function useGarment(id: string) {
  return useQuery({
    queryKey: queryKeys.wardrobe.detail(id),
    queryFn: () => wardrobeApi.get(id),
  });
}

/** Totals for the category tabs. */
export function useWardrobeStats() {
  return useQuery({ queryKey: statsKey, queryFn: () => wardrobeApi.stats() });
}

export function useAddGarment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewGarment) => wardrobeApi.create(input),
    // Every list and the tab counts can now be out of date.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.all() }),
  });
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (garment: Pick<Garment, 'id' | 'isFavorite'>) =>
      wardrobeApi.setFavorite(garment.id, !garment.isFavorite),
    onSuccess: updated => {
      // Show the new state on the open detail screen at once, then refresh the lists
      // (a "favourites only" list may have just gained or lost this garment).
      queryClient.setQueryData(queryKeys.wardrobe.detail(updated.id), updated);
      return queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
  });
}

/** Re-runs every wardrobe query, e.g. after the dev state switcher changes the scenario. */
export function useRefreshWardrobe() {
  const queryClient = useQueryClient();
  return () => queryClient.resetQueries({ queryKey: queryKeys.wardrobe.all() });
}
