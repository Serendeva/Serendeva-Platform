'use client';

import { ApiClientError } from '@serendeva/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';

const MAX_QUERY_RETRIES = 3;
/** A timeout and a rate limit can pass; any other 4xx is the answer, and a retry only delays it. */
const RETRYABLE_CLIENT_ERRORS: ReadonlySet<number> = new Set([408, 429]);

/**
 * A 4xx is the answer: a 401 has already been through one renewal in the API client, and a 403 or 404
 * will not change, so retrying only delays what the person sees. A timeout (408), a rate limit (429),
 * a 5xx and a network failure keep React Query's three retries.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (
    error instanceof ApiClientError &&
    error.status >= 400 &&
    error.status < 500 &&
    !RETRYABLE_CLIENT_ERRORS.has(error.status)
  ) {
    return false;
  }
  return failureCount < MAX_QUERY_RETRIES;
}

export function Providers({ children }: { children: ReactNode }): ReactNode {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
