import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
// A type only: it loads nothing, so Expo Go never sees the module.
import type { NotificationResponse } from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '../../api/client';
import { realtime } from '../../infrastructure/realtime/realtimeClient';
import { secureStorage } from '../../infrastructure/storage/secureStorage';

// Remote push (Expo push tokens), kept behind this one file. `expo-notifications` is loaded on
// demand, and never in Expo Go: Android Expo Go no longer supports remote push at all, and the
// module warns on import there. Every function fails soft (`unavailable` / `failed`), because a
// push that cannot be set up (a simulator, missing FCM/APNs credentials) must never break the app.

type NotificationsModule = typeof import('expo-notifications');

const TOKEN_KEY = 'serendeva.push.token';
/** The cached answer to "are pushes on for this phone?" (the Profile row); `[..., userId]` follows it. */
export const PUSH_SETTING_KEY = ['push', 'setting'] as const;
const OPT_OUT_KEY_PREFIX = 'serendeva.push.optout.';
const CHANNEL_ID = 'default';
/** Signing out must not wait on a slow network for this. */
const UNREGISTER_TIMEOUT_MS = 5_000;
/** If the phone never answers for a token (no APNs entitlement, say), give up rather than stay busy. */
const TOKEN_TIMEOUT_MS = 15_000;

export type PushPermission =
  | 'granted'
  | 'denied'
  | 'undetermined'
  /** Not possible here: Expo Go, or no EAS project to ask Expo for a token. */
  | 'unavailable';

export type PushRegistration = 'registered' | 'unavailable' | 'failed';

/** What a tapped push carries (`PushMessage.data` on the API). */
export interface PushTarget {
  readonly type: string;
  readonly targetId: string | null;
}

/**
 * The module, or null where it must not be loaded. `require` inside the function, not an import at
 * the top: the file is only read the first time it is asked for, so Expo Go never loads it.
 */
function load(): NotificationsModule | null {
  if (isRunningInExpoGo()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** The EAS project Expo issues push tokens for. */
function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/**
 * Maps the OS answer to ours. Android reports "denied" with `canAskAgain` until the person has
 * refused twice; until then the prompt can still be shown, so that is not yet "blocked".
 */
export function toPushPermission(answer: {
  readonly granted: boolean;
  readonly canAskAgain: boolean;
  readonly status: string;
}): PushPermission {
  if (answer.granted) return 'granted';
  if (answer.status === 'undetermined') return 'undetermined';
  return answer.canAskAgain ? 'undetermined' : 'denied';
}

export async function getPushPermission(): Promise<PushPermission> {
  const notifications = load();
  if (!notifications || projectId() === null) return 'unavailable';
  try {
    return toPushPermission(await notifications.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

/**
 * Asks the person. On Android 13 and later the prompt only appears once a notification channel
 * exists, so the channel is created first.
 */
export async function requestPushPermission(): Promise<PushPermission> {
  const notifications = load();
  if (!notifications || projectId() === null) return 'unavailable';
  try {
    if (Platform.OS === 'android') {
      await notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Séréndeva',
        importance: notifications.AndroidImportance.DEFAULT,
      });
    }
    return toPushPermission(await notifications.requestPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

/**
 * Gets this phone's Expo push token and gives it to the API (which moves it to the signed-in
 * account if another held it). Needs permission to already be granted.
 */
export async function registerPushToken(): Promise<PushRegistration> {
  const notifications = load();
  const project = projectId();
  if (!notifications || project === null) return 'unavailable';
  try {
    const { data: token } = await withTimeout(
      notifications.getExpoPushTokenAsync({ projectId: project }),
      TOKEN_TIMEOUT_MS,
    );
    await api.post('/notifications/push-tokens', {
      token,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
    });
    await secureStorage.set(TOKEN_KEY, token);
    return 'registered';
  } catch {
    // No FCM/APNs credentials, a simulator, no network: the app works without pushes.
    return 'failed';
  }
}

/** Whether this phone has a token registered for the signed-in account. */
export async function hasRegisteredPushToken(): Promise<boolean> {
  return (await secureStorage.get(TOKEN_KEY)) !== null;
}

/** Forgets this phone's token locally only (the API already has, or never had, it). */
export async function clearStoredPushToken(): Promise<void> {
  await secureStorage.remove(TOKEN_KEY);
}

/**
 * Tells the API to stop pushing to this phone, then forgets the token. Best effort: signing out
 * must work offline, and the next account to register the phone takes the token over anyway.
 */
export async function unregisterPushToken(): Promise<void> {
  const token = await secureStorage.get(TOKEN_KEY);
  if (token === null) return;
  try {
    await api.delete('/notifications/push-tokens', {
      body: { token },
      timeoutMs: UNREGISTER_TIMEOUT_MS,
    });
  } catch {
    // See above.
  }
  await clearStoredPushToken();
}

export async function isPushOptedOut(userId: string): Promise<boolean> {
  return (await secureStorage.get(OPT_OUT_KEY_PREFIX + userId)) !== null;
}

/** "Off in the app" is remembered per account, so signing in again does not turn it back on. */
export async function setPushOptedOut(
  userId: string,
  isOptedOut: boolean,
): Promise<void> {
  if (isOptedOut) await secureStorage.set(OPT_OUT_KEY_PREFIX + userId, '1');
  else await secureStorage.remove(OPT_OUT_KEY_PREFIX + userId);
}

/**
 * On launch while signed in: register quietly if the person already allowed pushes and has not
 * switched them off here. Never asks; the prompt belongs to the Profile row.
 */
export async function syncPushRegistration(userId: string): Promise<void> {
  if (await isPushOptedOut(userId)) return;
  if ((await getPushPermission()) !== 'granted') return;
  await registerPushToken();
}

/**
 * After the API dropped every push token of the account (a password change does): forget this
 * phone's stale one and register again, quietly, on the same terms as at launch: only if the
 * person allowed pushes and has not switched them off here.
 */
export async function restorePushRegistration(userId: string): Promise<void> {
  await clearStoredPushToken();
  await syncPushRegistration(userId);
}

/**
 * How a push that arrives while the app is open should look. When the live connection has already
 * shown a banner for the same event, a second one would repeat it, so the OS shows nothing; for
 * anything the banner does not cover (today's outfits are ready), or with the connection down, the
 * OS shows the push.
 */
export function foregroundBehaviour(isAlreadyShown: boolean): {
  readonly shouldShowBanner: boolean;
  readonly shouldShowList: boolean;
  readonly shouldPlaySound: boolean;
  readonly shouldSetBadge: boolean;
} {
  return {
    shouldShowBanner: !isAlreadyShown,
    shouldShowList: !isAlreadyShown,
    shouldPlaySound: false,
    shouldSetBadge: false,
  };
}

/** Reads `{ type, targetId }` out of a push's `data`; anything else is not ours. */
export function parsePushTarget(data: unknown): PushTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, targetId } = data as Record<string, unknown>;
  if (typeof type !== 'string' || type === '') return null;
  // "Today's outfits" points at no one thing: the API sends null, and a missing id means the same.
  if (
    targetId !== undefined &&
    targetId !== null &&
    typeof targetId !== 'string'
  ) {
    return null;
  }
  return { type, targetId: targetId ?? null };
}

/**
 * Starts listening: pushes that arrive in the foreground follow `foregroundBehaviour` (the caller
 * says which targets the live banner already covers), and a tap
 * (including the one that launched the app) is handed to `onTap`. Returns what stops it.
 */
export function listenToPush(
  onTap: (target: PushTarget) => void,
  isShownByBanner: (target: PushTarget) => boolean,
): () => void {
  let isStopped = false;
  let remove: (() => void) | null = null;

  void (async () => {
    const notifications = load();
    if (!notifications || isStopped) return;

    notifications.setNotificationHandler({
      handleNotification: async notification => {
        const target = parsePushTarget(notification.request.content.data);
        return foregroundBehaviour(
          realtime.isConnected() && target !== null && isShownByBanner(target),
        );
      },
    });

    const handle = (response: NotificationResponse): boolean => {
      if (
        response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER
      ) {
        return false;
      }
      const target = parsePushTarget(
        response.notification.request.content.data,
      );
      if (target) onTap(target);
      return target !== null;
    };

    const subscription = notifications.addNotificationResponseReceivedListener(
      response => {
        handle(response);
      },
    );
    remove = () => subscription.remove();

    // The tap that opened the app: it arrived before this listener existed.
    const launching = notifications.getLastNotificationResponse();
    if (launching) {
      handle(launching);
      notifications.clearLastNotificationResponse();
    }
  })();

  return () => {
    isStopped = true;
    remove?.();
  };
}
