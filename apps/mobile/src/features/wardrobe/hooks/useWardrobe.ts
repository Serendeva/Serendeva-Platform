import { queryKeys } from '@serendeva/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { Page } from '../../../core/api/client';
import { isApiError } from '../../../core/api/errors';
import { pollInterval } from '../../../core/infrastructure/realtime/realtimeClient';
import { wardrobeApi } from '../api/wardrobe.api';
import type {
  Garment,
  GarmentChanges,
  GarmentFilter,
  NewGarment,
  WardrobeAnalysis,
  WardrobeStats,
} from '../types';

const statsKey = [...queryKeys.wardrobe.all(), 'stats'] as const;

/**
 * How often to re-check while a photo is still being analysed (the AI worker usually takes
 * seconds to a minute) when no live connection is up to announce it.
 */
export const PROCESSING_POLL_MS = 5_000;

/** Insights read a minute ago are still current when the screen is opened again. */
const ANALYSIS_STALE_MS = 60_000;

export function isInProgress(garment: Pick<Garment, 'status'>): boolean {
  return garment.status === 'UPLOADING' || garment.status === 'PROCESSING';
}

/**
 * Poll while anything shown is still in progress; stop as soon as nothing is. Slower while
 * live updates are connected, since a `job:completed` event refreshes the wardrobe anyway.
 */
export function pollWhileProcessing(
  garments: readonly Pick<Garment, 'status'>[] | undefined,
): number | false {
  return garments?.some(isInProgress)
    ? pollInterval(PROCESSING_POLL_MS)
    : false;
}

function nextPage(last: Page<Garment>): number | undefined {
  const pagination = last.pagination;
  if (!pagination) return undefined;
  return pagination.page < pagination.totalPages
    ? pagination.page + 1
    : undefined;
}

// Queries hand their `signal` to the request, so a list nobody is looking at any more (filter
// switched, screen left, signed out) stops downloading instead of finishing in the background.

/**
 * The caller's garments, a page at a time, narrowed and ordered by `filter`. Change the filter
 * and the rows already on screen stay until the new ones arrive, so typing a search or picking
 * a sort never flashes the loading skeleton.
 */
export function useGarments(
  filter: GarmentFilter = {},
): UseInfiniteQueryResult<InfiniteData<Page<Garment>>> {
  return useInfiniteQuery({
    queryKey: queryKeys.wardrobe.list({ ...filter }),
    queryFn: ({ pageParam, signal }) =>
      wardrobeApi.list(filter, pageParam, signal),
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    getNextPageParam: nextPage,
    refetchInterval: query =>
      pollWhileProcessing(query.state.data?.pages.flatMap(page => page.items)),
  });
}

export function useGarment(id: string): UseQueryResult<Garment> {
  return useQuery({
    queryKey: queryKeys.wardrobe.detail(id),
    queryFn: ({ signal }) => wardrobeApi.get(id, signal),
    refetchInterval: query =>
      pollWhileProcessing(query.state.data ? [query.state.data] : undefined),
  });
}

/** Totals for the category tabs. */
export function useWardrobeStats(): UseQueryResult<WardrobeStats> {
  return useQuery({
    queryKey: statsKey,
    queryFn: ({ signal }) => wardrobeApi.stats(signal),
  });
}

/**
 * How the wardrobe is used. It sits under `wardrobe.all()`, so whatever changes a garment
 * (adding, editing, deleting, a wear, a finished photo job) refreshes it the next time it is
 * looked at. It never polls: the route is throttled, and the figures only move when something
 * in the app moves them.
 */
export function useWardrobeAnalysis(): UseQueryResult<WardrobeAnalysis> {
  return useQuery({
    queryKey: queryKeys.wardrobe.analysis(),
    queryFn: ({ signal }) => wardrobeApi.analysis(signal),
    staleTime: ANALYSIS_STALE_MS,
  });
}

export function useAddGarment(): UseMutationResult<Garment, Error, NewGarment> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewGarment) => wardrobeApi.create(input),
    onSuccess: garment => {
      // The upload's own response is the garment's first state, so whatever shows it (the
      // "Adding now" row) has something to draw before its first read.
      queryClient.setQueryData(queryKeys.wardrobe.detail(garment.id), garment);
      // Every list and the tab counts can now be out of date.
      return queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
  });
}

export function useToggleFavorite(): UseMutationResult<
  Garment,
  Error,
  Pick<Garment, 'id' | 'isFavorite'>
> {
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

export function useUpdateGarment(): UseMutationResult<
  Garment,
  Error,
  { readonly id: string; readonly changes: GarmentChanges }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }) => wardrobeApi.update(id, changes),
    onSuccess: updated => {
      // The open detail screen shows the new values at once; every list and the category
      // counts (and later the closet insights) refresh behind it. Not awaited: the form can
      // close now, the lists catch up a moment later.
      queryClient.setQueryData(queryKeys.wardrobe.detail(updated.id), updated);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
    onError: error => {
      // Removed on another device meanwhile: re-read, so the lists drop it and the screens
      // showing it (this form, the detail behind) learn it is gone. The cached item is kept
      // meanwhile, so nothing swaps to a loading state.
      if (!isApiError(error, 'GARMENT_NOT_FOUND')) return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
  });
}

export function useDeleteGarment(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => wardrobeApi.remove(id),
    onSuccess: (_result, id) => {
      // Drop the detail entry outright — refetching it would only 404.
      queryClient.removeQueries({ queryKey: queryKeys.wardrobe.detail(id) });
      return queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
  });
}
