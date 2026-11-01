import type { UpsertBodyMetricsInput } from '@serendeva/types';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { BodyMetricsRepositoryImpl } from '../../data/repositories/BodyMetricsRepositoryImpl';
import type { BodyMetrics } from '../../domain/entities/BodyMetrics';

// Manual wiring, no DI container (MOBILE_ARCHITECTURE.md §5).
const repository = new BodyMetricsRepositoryImpl();

// Measurements are private: this entry lives in memory only (the query cache is never persisted)
// and is dropped on sign-out with the rest of the cache.
const metricsKey = ['body-metrics', 'me'] as const;

/** The saved measurements, or null when there are none yet (not an error). */
export function useBodyMetrics(): UseQueryResult<BodyMetrics | null> {
  return useQuery({
    queryKey: metricsKey,
    queryFn: ({ signal }) => repository.get(signal),
  });
}

/**
 * Saves the changed measurements. `screen` is the screen it is used on: a `403 CONSENT_REQUIRED`
 * (consent withdrawn elsewhere) sends the person to the consent screen and back to that one.
 * That reroute replaces the screen, so anything typed and not yet saved is lost; accepted, as
 * it needs consent to be withdrawn on another device mid-edit.
 */
export function useSaveBodyMetrics(
  screen: 'BodyMeasurements' | 'AvatarMeasurements',
): UseMutationResult<BodyMetrics, Error, UpsertBodyMetricsInput> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: UpsertBodyMetricsInput) => repository.save(changes),
    meta: { consentResume: screen },
    onSuccess: saved => queryClient.setQueryData(metricsKey, saved),
  });
}

export function useDeleteBodyMetrics(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repository.remove(),
    onSuccess: () => queryClient.setQueryData(metricsKey, null),
  });
}
