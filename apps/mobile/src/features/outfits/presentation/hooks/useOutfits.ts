import { queryKeys } from '@serendeva/api-client';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { isApiError } from '../../../../core/api/errors';
import { pollInterval } from '../../../../core/infrastructure/realtime/realtimeClient';
import { OutfitRemoteDataSource } from '../../data/datasources/OutfitRemoteDataSource';
import { OutfitRepositoryImpl } from '../../data/repositories/OutfitRepositoryImpl';
import type {
  DailySuggestions,
  EventSuggestions,
  Outfit,
  SavedOutfitsPage,
} from '../../domain/entities/Outfit';
import { describeOutfitError } from '../utils/errors';

const repository = new OutfitRepositoryImpl(new OutfitRemoteDataSource());

/** The cache key of today's suggestions; the realtime handler refreshes it by the `outfits` prefix. */
const dailyKey = [...queryKeys.outfits.all(), 'daily'] as const;

/** The cache key of one event's suggestions; under `outfits`, so the realtime handler refreshes it too. */
function eventSuggestionsKey(calendarEventId: string): readonly string[] {
  return [...queryKeys.outfits.all(), 'event', calendarEventId];
}

/** The cache key of how many outfits are kept; saving one refreshes it. */
const savedCountKey = [...queryKeys.outfits.all(), 'saved-count'] as const;

/** How often to look again while the AI is still choosing, when no live connection will announce it. */
export const GENERATING_POLL_MS = 5_000;
/** Stop asking after this long: if the worker is down, polling forever helps nobody. "Check again" stays. */
export const MAX_GENERATING_WAIT_MS = 3 * 60_000;

/** Milliseconds until the next look while the AI is choosing, or false once it has been waited on long enough. */
export function pollDelayWhileGenerating(waitedMs: number): number | false {
  return waitedMs < MAX_GENERATING_WAIT_MS
    ? pollInterval(GENERATING_POLL_MS)
    : false;
}

/** Today's outfit suggestions. Polls while they are being made, up to a limit. */
export function useDailyOutfits(): UseQueryResult<DailySuggestions> {
  const waitingSince = useRef<number | null>(null);
  return useQuery({
    queryKey: dailyKey,
    queryFn: ({ signal }) => repository.getDailySuggestions(signal),
    refetchInterval: query => {
      if (query.state.data?.status !== 'generating') {
        waitingSince.current = null;
        return false;
      }
      waitingSince.current ??= Date.now();
      return pollDelayWhileGenerating(Date.now() - waitingSince.current);
    },
  });
}

/** One event's suggestions, and whether and how the person asked for them. */
export interface EventOutfits {
  readonly suggestions: UseQueryResult<EventSuggestions>;
  /** The person asked, here or earlier (the answer is still cached): nothing is asked before. */
  readonly isAsked: boolean;
  /** The person asks, or tries again: the only request that may start a run. */
  readonly ask: () => void;
}

/**
 * Suggestions for one calendar event, once the person asks: asking can start a run, which counts
 * against the day's limit. Polls while they are being made, up to a limit. A refresh on its own
 * (polling, a live event, "Check again") only reads the run's job: after a failed run, asking again
 * would start another, so only the person's press does that.
 */
export function useEventOutfits(calendarEventId: string): EventOutfits {
  const queryClient = useQueryClient();
  const queryKey = eventSuggestionsKey(calendarEventId);
  const [isAsked, setIsAsked] = useState(
    () => queryClient.getQueryData(queryKey) !== undefined,
  );
  const isPressed = useRef(false);
  const waitingSince = useRef<number | null>(null);
  const suggestions = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<EventSuggestions> => {
      const isByPress = isPressed.current;
      isPressed.current = false;
      const last = queryClient.getQueryData<EventSuggestions>(queryKey);
      if (!isByPress && last?.status === 'failed') return last;
      if (!isByPress && last?.status === 'generating') {
        const run = await repository.getSuggestionRunState(last.jobId, signal);
        if (run === 'failed') return { status: 'failed' };
        if (run === 'active') return last;
        // Finished (or forgotten): the API answers with the set it kept.
      }
      try {
        return await repository.getEventSuggestions(calendarEventId, signal);
      } catch (error) {
        // Deleted, on another device: the calendar around these suggestions follows.
        if (isApiError(error, 'CALENDAR_EVENT_NOT_FOUND')) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.calendar.all(),
          });
        }
        throw error;
      }
    },
    enabled: isAsked,
    refetchInterval: query => {
      if (query.state.data?.status !== 'generating') {
        waitingSince.current = null;
        return false;
      }
      waitingSince.current ??= Date.now();
      return pollDelayWhileGenerating(Date.now() - waitingSince.current);
    },
  });
  const ask = (): void => {
    isPressed.current = true;
    if (isAsked) void suggestions.refetch();
    else setIsAsked(true);
  };
  return { suggestions, isAsked, ask };
}

/** The cache key of the kept outfits' list; saving or deleting an outfit refreshes it. */
const savedListKey = [...queryKeys.outfits.all(), 'saved'] as const;

function outfitDetailKey(outfitId: string): readonly string[] {
  return [...queryKeys.outfits.all(), 'detail', outfitId];
}

/** One outfit for try-on, or null when it has been deleted. */
export function useOutfit(outfitId: string): UseQueryResult<Outfit | null> {
  return useQuery({
    queryKey: outfitDetailKey(outfitId),
    queryFn: async ({ signal }) => {
      try {
        return await repository.getOutfit(outfitId, signal);
      } catch (error) {
        if (isApiError(error, 'OUTFIT_NOT_FOUND')) return null;
        throw error;
      }
    },
  });
}

/** The outfits the person kept, a page at a time. */
export function useSavedOutfits(): UseInfiniteQueryResult<
  InfiniteData<SavedOutfitsPage>
> {
  return useInfiniteQuery({
    queryKey: savedListKey,
    queryFn: ({ pageParam, signal }) =>
      repository.getSavedPage(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: last => last.nextPage ?? undefined,
  });
}

/**
 * Keeps a look built from wardrobe garments as an outfit, so it can be tried on and found again.
 * If the same garments are already a kept outfit, that one is used instead of making a second.
 */
export function useSaveLook(): UseMutationResult<
  Outfit,
  Error,
  { readonly garmentIds: readonly string[]; readonly name?: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ garmentIds, name }) =>
      (await repository.findSavedWithGarments(garmentIds)) ??
      repository.createOutfit(garmentIds, name),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: savedListKey }),
        queryClient.invalidateQueries({ queryKey: savedCountKey }),
      ]),
  });
}

/**
 * Deletes a kept outfit; its card, the count on Profile and today's "Saved" marks are read again.
 * The API removes the outfit's planned entries too, so the Calendar is read again as well.
 */
export function useDeleteOutfit(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (outfitId: string) => repository.deleteOutfit(outfitId),
    onSuccess: (_result, outfitId) => {
      // A successful deletion is authoritative, even while another tab still holds its detail.
      queryClient.setQueryData(outfitDetailKey(outfitId), null);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.outfits.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() }),
      ]);
    },
  });
}

/** How many outfits the person has kept, for the Profile's figures. */
export function useSavedOutfitCount(): UseQueryResult<number> {
  return useQuery({
    queryKey: savedCountKey,
    queryFn: ({ signal }) => repository.countSaved(signal),
  });
}

export function useSaveOutfit(): UseMutationResult<Outfit, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (outfitId: string) => repository.saveOutfit(outfitId),
    onSuccess: saved => {
      void queryClient.invalidateQueries({ queryKey: savedCountKey });
      void queryClient.invalidateQueries({ queryKey: savedListKey });
      // Show it saved at once, without asking the AI run for the list again.
      queryClient.setQueryData<DailySuggestions>(dailyKey, current =>
        current?.status === 'ready'
          ? {
              ...current,
              outfits: current.outfits.map(outfit =>
                outfit.id === saved.id ? { ...outfit, isSaved: true } : outfit,
              ),
            }
          : current,
      );
    },
  });
}

/**
 * Marks an outfit as worn today. The API does not say which outfits were worn today, so the ones
 * marked in this visit are remembered here; marking one again is safe (one wear per outfit per day).
 * The garments' wear counts change, so the wardrobe is read again.
 */
export function useWearOutfit(): {
  readonly wear: (outfitId: string) => void;
  readonly wornIds: ReadonlySet<string>;
  /** The outfit being marked right now, if any. */
  readonly pendingId: string | null;
  readonly error: Error | null;
} {
  const queryClient = useQueryClient();
  const [wornIds, setWornIds] = useState<ReadonlySet<string>>(new Set());
  const mutation = useMutation({
    mutationFn: (outfitId: string) => repository.markWorn(outfitId),
    onSuccess: (_result, outfitId) => {
      setWornIds(current => new Set(current).add(outfitId));
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.all(),
      });
    },
  });
  return {
    wear: outfitId => {
      if (!mutation.isPending) mutation.mutate(outfitId);
    },
    wornIds,
    pendingId: mutation.isPending ? mutation.variables : null,
    error: mutation.error,
  };
}

/** What another screen needs to know about the best of today's suggestions. */
export type TodaysOutfit =
  | { readonly status: 'loading' }
  | { readonly status: 'generating' }
  | { readonly status: 'ready'; readonly outfit: Outfit }
  | { readonly status: 'none' }
  | { readonly status: 'error'; readonly message: string };

/**
 * The best match of today's suggestions (the API sends them best first), for the Avatar tab's
 * "Today's outfit". Shares the Outfits tab's query, so it costs no extra suggestion run.
 */
export function useTodaysOutfit(): {
  readonly today: TodaysOutfit;
  readonly refresh: () => void;
  readonly isRefreshing: boolean;
} {
  const daily = useDailyOutfits();
  const refresh = () => void daily.refetch();

  if (daily.isPending) {
    return { today: { status: 'loading' }, refresh, isRefreshing: true };
  }
  // A failed background refresh keeps the last answer; only an empty start is an error.
  if (daily.data === undefined) {
    return {
      today: { status: 'error', message: describeOutfitError(daily.error) },
      refresh,
      isRefreshing: daily.isFetching,
    };
  }
  const isRefreshing = daily.isFetching;
  if (daily.data.status === 'generating') {
    return { today: { status: 'generating' }, refresh, isRefreshing };
  }
  const [best] = daily.data.outfits;
  return {
    today: best ? { status: 'ready', outfit: best } : { status: 'none' },
    refresh,
    isRefreshing,
  };
}
