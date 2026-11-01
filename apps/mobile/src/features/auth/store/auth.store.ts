import { ApiClientError } from '@serendeva/api-client';
import {
  publicUserSchema,
  type AuthResponse,
  type DeleteAccountResponse,
  type PublicUser,
} from '@serendeva/types';
import { create } from 'zustand';
import {
  avatarModelCache,
  tryOnModelCache,
} from '../../../core/capabilities/models/avatarModelCache';
import { setApiAuthHandlers } from '../../../core/api/client';
import { clearNotifications } from '../../../core/capabilities/notifications/inAppNotifications';
import {
  clearStoredPushToken,
  PUSH_SETTING_KEY,
  restorePushRegistration,
  unregisterPushToken,
} from '../../../core/capabilities/notifications/push';
import { queryClient } from '../../../core/infrastructure/cache/queryClient';
import { realtime } from '../../../core/infrastructure/realtime/realtimeClient';
import { secureStorage } from '../../../core/infrastructure/storage/secureStorage';
import { authApi } from '../api/auth.api';

const REFRESH_TOKEN_KEY = 'serendeva.auth.refreshToken';
const USER_KEY = 'serendeva.auth.user';

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

interface AuthState {
  /** `bootstrapping` until the stored session has been checked at launch. */
  readonly status: AuthStatus;
  readonly user: PublicUser | null;
  /**
   * Kept in memory only. It can be null while `authenticated`: after an offline launch the
   * stored session is trusted but not yet renewed, and the API client renews it on first use.
   */
  readonly accessToken: string | null;
  /**
   * Set when the person has just closed their account: signing in again before `purgeAt`
   * (an ISO time) cancels it. The sign-in screen says so; any sign-in clears it.
   */
  readonly deletion: { readonly purgeAt: string } | null;
}

const SIGNED_OUT: AuthState = {
  status: 'unauthenticated',
  user: null,
  accessToken: null,
  deletion: null,
};

export const useAuthStore = create<AuthState>(() => ({
  status: 'bootstrapping',
  user: null,
  accessToken: null,
  deletion: null,
}));

async function readStoredUser(): Promise<PublicUser | null> {
  const raw = await secureStorage.get(USER_KEY);
  if (!raw) return null;
  try {
    const parsed = publicUserSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function clearSession(): Promise<void> {
  await Promise.all([
    secureStorage.remove(REFRESH_TOKEN_KEY),
    secureStorage.remove(USER_KEY),
    // Whoever signs in next on this phone registers their own.
    clearStoredPushToken(),
  ]);
  useAuthStore.setState(SIGNED_OUT);
  // Cached queries belong to the account that just ended; the next one must never see them.
  queryClient.clear();
  avatarModelCache.clear();
  tryOnModelCache.clear();
}

/** Stores a fresh login/registration and switches the app to its signed-in state. */
export async function establishSession(auth: AuthResponse): Promise<void> {
  await Promise.all([
    secureStorage.set(REFRESH_TOKEN_KEY, auth.refreshToken),
    secureStorage.set(USER_KEY, JSON.stringify(auth.user)),
  ]);
  useAuthStore.setState({
    status: 'authenticated',
    user: auth.user,
    accessToken: auth.accessToken,
    deletion: null,
  });
}

/**
 * A password change ended every session and handed this phone a new one: it replaces the stored
 * pair (the old refresh token is dead, so the next renewal would sign the person out) and the
 * user. The API also dropped the account's push tokens, this phone's included, so that is put
 * right in the background.
 */
export async function completePasswordChange(
  auth: AuthResponse,
): Promise<void> {
  await establishSession(auth);
  void restorePushRegistration(auth.user.id).finally(() =>
    queryClient.invalidateQueries({ queryKey: PUSH_SETTING_KEY }),
  );
}

/** The profile was edited: keep the name the app shows, here and after the next launch. */
export async function updateStoredUser(user: PublicUser): Promise<void> {
  await secureStorage.set(USER_KEY, JSON.stringify(user));
  useAuthStore.setState({ user });
}

let refreshInFlight: Promise<string | null> | null = null;

async function renewAccessToken(): Promise<string | null> {
  const refreshToken = await secureStorage.get(REFRESH_TOKEN_KEY);
  if (!refreshToken) {
    await clearSession();
    return null;
  }

  try {
    const pair = await authApi.refresh(refreshToken);
    // Refresh tokens rotate: the old one is dead the moment the server answers, so the new
    // one is persisted before anything else can use the session.
    await secureStorage.set(REFRESH_TOKEN_KEY, pair.refreshToken);
    useAuthStore.setState({ accessToken: pair.accessToken });
    return pair.accessToken;
  } catch (err) {
    // The server rejected the token (expired, revoked, reuse detected): the session is over.
    // Anything else -- offline, timeout, a 5xx -- says nothing about the session, so it is
    // kept and the caller simply fails for now.
    if (
      err instanceof ApiClientError &&
      (err.status === 401 || err.status === 403)
    ) {
      await clearSession();
    }
    return null;
  }
}

/**
 * Renews the access token using the stored refresh token. Concurrent callers share one
 * request: the API detects a refresh token presented twice as theft and revokes the whole
 * session, so two parallel refreshes would log the user out.
 */
export function refreshSession(): Promise<string | null> {
  refreshInFlight ??= renewAccessToken().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

let bootstrapInFlight: Promise<void> | null = null;

async function restoreSession(): Promise<void> {
  const [refreshToken, user] = await Promise.all([
    secureStorage.get(REFRESH_TOKEN_KEY),
    readStoredUser(),
  ]);
  if (!refreshToken || !user) {
    await clearSession();
    return;
  }

  useAuthStore.setState({ user });
  await refreshSession();
  // refreshSession signs out on a rejected token. If it merely could not reach the server,
  // the stored session stands and the user goes straight into the app.
  if (useAuthStore.getState().status === 'bootstrapping') {
    useAuthStore.setState({ status: 'authenticated' });
  }
}

/** Restores the stored session at launch. Safe to call more than once. */
export function bootstrapSession(): Promise<void> {
  bootstrapInFlight ??= restoreSession();
  return bootstrapInFlight;
}

/** Signs out: revokes the refresh token server-side (best effort), then clears local state. */
export async function endSession(): Promise<void> {
  // First, while the access token still works: this phone stops getting this account's pushes.
  await unregisterPushToken();
  const refreshToken = await secureStorage.get(REFRESH_TOKEN_KEY);
  if (refreshToken) {
    try {
      await authApi.logout(refreshToken);
    } catch {
      // Signing out must work offline too. The token simply expires server-side on its own.
    }
  }
  await clearSession();
}

/**
 * The account has been closed: the server already ended every session, so only the local
 * one is left to clear. The sign-in screen then tells the person how to undo it.
 */
export async function completeAccountDeletion(
  response: DeleteAccountResponse,
): Promise<void> {
  await clearSession();
  useAuthStore.setState({ deletion: { purgeAt: response.purgeAt } });
}

/** Test seam: forget the in-flight/launch state so each test starts from a cold app. */
export function resetAuthForTests(): void {
  refreshInFlight = null;
  bootstrapInFlight = null;
  useAuthStore.setState({
    status: 'bootstrapping',
    user: null,
    accessToken: null,
    deletion: null,
  });
}

// The live connection belongs to a signed-in session: opened on entering it (sign-in or a
// restored session), closed on leaving it (sign-out or an expired session), so it never
// carries a token from one account into the next.
useAuthStore.subscribe((state, previous) => {
  const wasSignedIn = previous.status === 'authenticated';
  const isSignedIn = state.status === 'authenticated';
  if (isSignedIn && !wasSignedIn) {
    realtime.start({
      getAccessToken: () => useAuthStore.getState().accessToken,
      refreshAccessToken: refreshSession,
    });
  } else if (!isSignedIn && wasSignedIn) {
    realtime.stop();
    clearNotifications();
  }
});

setApiAuthHandlers({
  getAccessToken: () => useAuthStore.getState().accessToken,
  refreshAccessToken: refreshSession,
});
