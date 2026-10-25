import { ApiClientError, queryKeys } from '@serendeva/api-client';
import {
  MutationCache,
  QueryClient,
  type MutationMeta,
} from '@tanstack/react-query';
import { StackActions } from '@react-navigation/native';
import { isApiError } from '../../api/errors';
import type { ConsentResumeTarget } from '../../navigation/consent';
import { navigationRef } from '../../navigation/navigationRef';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      /**
       * Opt-in: a `403 CONSENT_REQUIRED` from this mutation routes to the body-data consent
       * screen, which carries on to this screen afterwards. A stack screen (it is replaced).
       */
      consentResume?: Exclude<ConsentResumeTarget, 'Profile'>;
    };
  }
}

/**
 * The API refuses a body-data write with `403 CONSENT_REQUIRED` when consent was never given
 * or was withdrawn elsewhere. Forget the cached answer, and, if the person is still on the
 * screen that made the request, replace it with the consent screen (DESIGN_SYSTEM.md §7.3).
 */
function routeConsentRefusal(
  error: unknown,
  meta: MutationMeta | undefined,
  client: QueryClient,
): void {
  const resume = meta?.consentResume;
  if (!resume || !isApiError(error, 'CONSENT_REQUIRED')) return;

  void client.invalidateQueries({ queryKey: queryKeys.auth.me() });

  // Never move someone who has already gone elsewhere, or who is already on the consent screen.
  if (!navigationRef.isReady()) return;
  if (navigationRef.getCurrentRoute()?.name !== resume) return;
  navigationRef.dispatch(StackActions.replace('BodyDataConsent', { resume }));
}

/** How many times a failed read is tried again before its error is shown. */
const MAX_QUERY_RETRIES = 2;

/**
 * Whether a failed read is tried again. A 4xx is the server's answer to this very request (a
 * throttled route, a missing item, a refused change), so asking again cannot change it, and for a
 * 429 it only extends the wait. A server fault, a lost connection or a timeout is worth two more
 * tries.
 */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (
    error instanceof ApiClientError &&
    error.status >= 400 &&
    error.status < 500
  ) {
    return false;
  }
  return failureCount < MAX_QUERY_RETRIES;
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _onMutateResult, mutation, context) =>
      routeConsentRefusal(error, mutation.meta, context.client),
  }),
  defaultOptions: {
    queries: { retry: shouldRetryQuery, staleTime: 30_000, gcTime: 5 * 60_000 },
  },
});
