import { queryKeys } from '@serendeva/api-client';
import type {
  PreferencesResponse,
  UpdatePreferencesInput,
} from '@serendeva/types';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { preferencesApi } from '../api/preferences.api';

const preferencesKey = ['preferences', 'me'] as const;

/** The saved style preferences: empty lists, not an error, for a person who has set none. */
export function usePreferences(): UseQueryResult<PreferencesResponse> {
  return useQuery({
    queryKey: preferencesKey,
    queryFn: ({ signal }) => preferencesApi.get(signal),
  });
}

/**
 * Saves a change, then shows it everywhere it is read. The suggestions are built from these, and the
 * API starts a new run (a 202) the next time they are asked for, so everything under "outfits" (today's
 * looks, the Avatar tab's pick) is marked stale and the tabs that are open ask again at once.
 */
export function useSavePreferences(): UseMutationResult<
  PreferencesResponse,
  Error,
  UpdatePreferencesInput
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: preferencesApi.update,
    onSuccess: saved => {
      queryClient.setQueryData(preferencesKey, saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.outfits.all() });
    },
  });
}
