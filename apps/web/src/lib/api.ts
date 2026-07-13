import { createApiClient } from '@serendeva/api-client';

/** Shared API client for the web portal. */
export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  getToken: () =>
    typeof window !== 'undefined' ? window.localStorage.getItem('accessToken') : null,
});
