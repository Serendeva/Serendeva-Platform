import type { AuthResponse } from '@serendeva/types';

/** Keys an earlier build wrote to localStorage. Removed so no token outlives that build. */
const LEGACY_STORAGE_KEYS = ['accessToken', 'currentUser', 'refreshToken'] as const;

/** One name for every tab of the portal, so only one tab at a time spends the refresh cookie. */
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
   * Gets a new access token with `refresh`, or `null` when the session is gone. Refresh tokens
   * rotate and replaying one revokes the whole session, so calls made while one is running share
   * it, and `runExclusive` keeps other tabs from refreshing at the same moment.
   */
  renew(refresh: () => Promise<{ readonly accessToken: string }>): Promise<string | null>;
  /** Resolves once a renewal in flight has finished (sign-out waits for it). */
  settled(): Promise<void>;
}

export interface SessionStoreOptions {
  /** Runs the refresh while no other tab is refreshing. Defaults to running it directly. */
  readonly runExclusive?: <T>(task: () => Promise<T>) => Promise<T>;
  /** Called when a renewal finds no session (the cookie expired or was revoked). */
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
    } catch {
      if (epoch !== startEpoch) return accessToken;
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
    settled: async () => {
      await pending;
    },
  };
}

/** Serialises the refresh across tabs with the Web Locks API, where the browser has it. */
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
