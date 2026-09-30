import { ApiClientError } from '@serendeva/api-client';

/**
 * React Query `retry` policy: a 4xx will not change on retry, so show it at once;
 * anything else (5xx, network, bad response) gets one more try.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiClientError && error.status < 500) return false;
  return failureCount < 1;
}
