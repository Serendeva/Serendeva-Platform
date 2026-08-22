import type { AuthResponse } from '@serendeva/types';

const ACCESS_TOKEN_KEY = 'accessToken';
const CURRENT_USER_KEY = 'currentUser';
const LEGACY_REFRESH_TOKEN_KEY = 'refreshToken';

export function persistSession(result: AuthResponse, storage: Storage): void {
  storage.setItem(ACCESS_TOKEN_KEY, result.accessToken);
  storage.setItem(CURRENT_USER_KEY, JSON.stringify(result.user));
  storage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
}

export function getAccessToken(storage: Storage): string | null {
  return storage.getItem(ACCESS_TOKEN_KEY);
}
