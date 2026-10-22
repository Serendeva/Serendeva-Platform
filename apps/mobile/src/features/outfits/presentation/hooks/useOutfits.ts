import { queryKeys } from '@serendeva/api-client';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useRef } from 'react';
import { pollInterval } from '../../../../core/infrastructure/realtime/realtimeClient';
import { OutfitRemoteDataSource } from '../../data/datasources/OutfitRemoteDataSource';
import { OutfitRepositoryImpl } from '../../data/repositories/OutfitRepositoryImpl';
import type { DailySuggestions, Outfit } from '../../domain/entities/Outfit';

const repository = new OutfitRepositoryImpl(new OutfitRemoteDataSource());

/** The cache key of today's suggestions; the realtime handler refreshes it by the `outfits` prefix. */
const dailyKey = [...queryKeys.outfits.all(), 'daily'] as const;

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

export function useSaveOutfit(): UseMutationResult<Outfit, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (outfitId: string) => repository.saveOutfit(outfitId),
    onSuccess: saved => {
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
