'use client';

import { ApiClientError } from '@serendeva/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';

const MAX_QUERY_RETRIES = 3;

/**
 * A 401 has already been through one renewal in the API client; retrying it only delays the move to
 * sign-in. Other failures keep React Query's three retries.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiClientError && error.status === 401) return false;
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
