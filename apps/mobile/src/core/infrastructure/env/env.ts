import Constants from 'expo-constants';
import { Platform } from 'react-native';

const API_PREFIX = '/api/v1';
const DEFAULT_API_ORIGIN = 'http://localhost:3001';

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Where the API lives. `EXPO_PUBLIC_API_URL` (full URL including /api/v1) wins when set —
 * a physical device needs it, pointed at the dev machine's LAN IP. Otherwise the origin
 * comes from app.config.ts (`extra.apiBaseUrl`, chosen by APP_ENV).
 */
function resolveApiUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL;
  if (explicit) return stripTrailingSlashes(explicit);

  const extra = Constants.expoConfig?.extra as
    { apiBaseUrl?: string } | undefined;
  let origin = extra?.apiBaseUrl ?? DEFAULT_API_ORIGIN;
  // Inside the Android emulator "localhost" is the emulator itself; the host is 10.0.2.2.
  if (Platform.OS === 'android') {
    origin = origin.replace(
      /\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/,
      '//10.0.2.2',
    );
  }
  return `${stripTrailingSlashes(origin)}${API_PREFIX}`;
}

export const env = {
  apiUrl: resolveApiUrl(),
  environment: process.env.EXPO_PUBLIC_ENV ?? 'development',
};
