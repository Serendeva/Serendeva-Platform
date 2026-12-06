import type { AuthResponse } from '@serendeva/types';

/** Keys an earlier build wrote to localStorage. Removed so no token outlives that build. */
const LEGACY_STORAGE_KEYS = ['accessToken', 'currentUser', 'refreshToken'] as const;

/**
 * The portal's session (SECURITY.md §1). The access token lives in memory only, so script on the
 * page cannot read it from storage; a reload starts without one and renews through the HttpOnly
 * refresh cookie. The refresh token is never read or kept here.
 */
export interface SessionStore {
  getAccessToken(): string | null;
  setSession(result: Pick<AuthResponse, 'accessToken'>): void;
  clear(): void;
  /**
   * Gets a new access token with `refresh`, or `null` when the session is gone. Refresh tokens
   * rotate and replaying one revokes the session, so calls made while one is running share it.
   */
  renew(refresh: () => Promise<{ readonly accessToken: string }>): Promise<string | null>;
}

export function createSessionStore(): SessionStore {
  let accessToken: string | null = null;
  let pending: Promise<string | null> | null = null;

  return {
    getAccessToken: () => accessToken,
    setSession: (result) => {
      accessToken = result.accessToken;
    },
    clear: () => {
      accessToken = null;
    },
    renew: (refresh) => {
      pending ??= refresh()
        .then(
          (pair) => {
            accessToken = pair.accessToken;
            return accessToken;
          },
          () => {
            accessToken = null;
            return null;
          },
        )
        .finally(() => {
          pending = null;
        });
      return pending;
    },
  };
}

export function removeLegacyTokens(storage: Storage): void {
  LEGACY_STORAGE_KEYS.forEach((key) => storage.removeItem(key));
}

/** The one session for this browser tab. */
export const session: SessionStore = createSessionStore();
