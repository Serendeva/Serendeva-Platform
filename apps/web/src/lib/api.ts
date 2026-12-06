import { createApiClient } from '@serendeva/api-client';
import { removeLegacyTokens, session } from './auth';

if (typeof window !== 'undefined') removeLegacyTokens(window.localStorage);

/** Shared API client for the web portal. A 401 renews the session through the refresh cookie. */
export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  getToken: () => session.getAccessToken(),
  refreshAccessToken: () => session.renew(() => api.auth.refresh()),
});
