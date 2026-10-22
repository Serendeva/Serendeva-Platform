import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * The browser preview (`expo start --web`, development only) has no keychain, so it falls back to
 * `localStorage`, which is NOT secure storage. The shipped iOS and Android apps never take this path.
 */
const isBrowserPreview = Platform.OS === 'web';

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Keychain (iOS) / Keystore-backed (Android) storage for secrets such as the refresh token.
 * Keys may only contain alphanumerics, ".", "-" and "_".
 */
export const secureStorage = {
  /**
   * Resolves null when the value is missing OR unreadable. An unreadable entry (e.g. an
   * Android backup restored onto a device with a different keystore) is not recoverable,
   * so callers treat both the same way: as if nothing was stored.
   */
  async get(key: string): Promise<string | null> {
    try {
      if (isBrowserPreview) return browserStorage()?.getItem(key) ?? null;
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },

  async set(key: string, value: string): Promise<void> {
    if (isBrowserPreview) {
      browserStorage()?.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value, {
      // Readable by background work after the first unlock, and never migrated to another device.
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },

  async remove(key: string): Promise<void> {
    try {
      if (isBrowserPreview) {
        browserStorage()?.removeItem(key);
        return;
      }
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Nothing useful to do if an entry cannot be deleted; it is unreadable to us anyway.
    }
  },
};
