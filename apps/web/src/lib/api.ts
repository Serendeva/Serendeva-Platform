import { createApiClient } from '@serendeva/api-client';
import { createSessionStore, crossTabExclusive, removeLegacyTokens } from './auth';

const SIGN_IN_PATH = '/login';

if (typeof window !== 'undefined') removeLegacyTokens(() => window.localStorage);

/** The one session for this browser tab. A session that cannot be renewed goes back to sign-in. */
export const session = createSessionStore({
  runExclusive: crossTabExclusive,
  onSessionEnded: () => {
    if (typeof window !== 'undefined' && window.location.pathname !== SIGN_IN_PATH) {
      window.location.replace(SIGN_IN_PATH);
    }
  },
});

/** Shared API client for the web portal. A missing or expired token renews through the cookie. */
export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  getToken: () => session.getAccessToken(),
  refreshAccessToken: () => session.renew(() => api.auth.refresh()),
});
