import { createApiClient } from '@serendeva/api-client';
import { getAccessToken } from './auth';

/** Shared API client for the web portal. */
export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  getToken: () => (typeof window !== 'undefined' ? getAccessToken(window.localStorage) : null),
});
