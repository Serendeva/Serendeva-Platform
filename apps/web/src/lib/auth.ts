import { ApiClientError } from '@serendeva/api-client';
import type { AuthResponse } from '@serendeva/types';

/** Keys an earlier build wrote to localStorage. Removed so no token outlives that build. */
const LEGACY_STORAGE_KEYS = ['accessToken', 'currentUser', 'refreshToken'] as const;

/**
 * One name for every tab of the portal, so only one tab at a time uses the refresh cookie (a
 * refresh rotates it, a sign-out revokes it).
 */
export const REFRESH_LOCK_NAME = 'serendeva-session-refresh';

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
   * Gets a new access token with `refresh`, or `null` when there is none. Refresh tokens rotate
   * and replaying one revokes the whole session, so calls made while one is running share it, and
   * `runExclusive` keeps other tabs from refreshing at the same moment. Only a refused refresh (401)
   * ends the session; a network error or a server error rejects with that error and leaves the
   * session for the next try.
   */
  renew(refresh: () => Promise<{ readonly accessToken: string }>): Promise<string | null>;
  /**
   * Signs out: waits for this tab's renewal, then runs `logout` under the same cross-tab lock, so no
   * tab rotates the cookie while it is being revoked. The token is forgotten only when `logout`
   * succeeds; a failed `logout` rejects and leaves the user signed in.
   */
  endSession(logout: () => Promise<unknown>): Promise<void>;
}

export interface SessionStoreOptions {
  /** Runs the refresh while no other tab is refreshing. Defaults to running it directly. */
  readonly runExclusive?: <T>(task: () => Promise<T>) => Promise<T>;
  /** Called when a refresh is refused (the cookie expired or was revoked). */
  readonly onSessionEnded?: () => void;
}

export function createSessionStore({
  runExclusive = (task) => task(),
  onSessionEnded,
}: SessionStoreOptions = {}): SessionStore {
  let accessToken: string | null = null;
  // Bumped by sign-in and sign-out: a renewal that started before either must not overwrite them.
  let epoch = 0;
  let renewalId = 0;
  let inFlight: number | null = null;
  let pending: Promise<string | null> = Promise.resolve(null);

  async function renewOnce(
    refresh: () => Promise<{ readonly accessToken: string }>,
    id: number,
    startEpoch: number,
  ): Promise<string | null> {
    try {
      const pair = await runExclusive(refresh);
      if (epoch === startEpoch) accessToken = pair.accessToken;
      return accessToken;
    } catch (error) {
      if (epoch !== startEpoch) return accessToken;
      // Not a 401: the request fails with this error, which React Query retries, renewing again.
      if (!isRefused(error)) throw error;
      accessToken = null;
      onSessionEnded?.();
      return null;
    } finally {
      if (inFlight === id) inFlight = null;
    }
  }

  return {
    getAccessToken: () => accessToken,
    setSession: (result) => {
      epoch += 1;
      accessToken = result.accessToken;
    },
    clear: () => {
      epoch += 1;
      accessToken = null;
    },
    renew: (refresh) => {
      if (inFlight !== null) return pending;
      renewalId += 1;
      // Marked in flight before it starts, so even a refresh that fails at once is cleared again.
      inFlight = renewalId;
      pending = renewOnce(refresh, renewalId, epoch);
      return pending;
    },
    endSession: async (logout) => {
      // A renewal of this tab would rotate the cookie after logout revoked the old one.
      try {
        await pending;
      } catch {
        // A renewal that failed has finished too; its caller already has the error.
      }
      await runExclusive(logout);
      epoch += 1;
      accessToken = null;
    },
  };
}

/** The refresh cookie was refused: expired, revoked or replayed. Anything else is worth a retry. */
function isRefused(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 401;
}

/** Serialises cookie use (refresh, sign-out) across tabs with the Web Locks API, where present. */
export async function crossTabExclusive<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return task();
  return await navigator.locks.request(REFRESH_LOCK_NAME, task);
}

/** Removes old tokens. Storage can be unavailable (site data blocked): then there is nothing to do. */
export function removeLegacyTokens(getStorage: () => Storage): void {
  try {
    const storage = getStorage();
    LEGACY_STORAGE_KEYS.forEach((key) => storage.removeItem(key));
  } catch {
    // Reading `window.localStorage` throws a SecurityError when the user blocks site data.
  }
}
