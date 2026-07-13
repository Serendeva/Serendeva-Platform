import { createApiClient } from '@serendeva/api-client';
import { useAuthStore } from '../stores/auth.store';

/** Shared API client for the mobile app. */
export const api = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1',
  getToken: () => useAuthStore.getState().accessToken,
});
