import type { ExpoConfig } from 'expo/config';

type AppEnv = 'development' | 'staging' | 'production';

const APP_ENV = (process.env.APP_ENV as AppEnv) ?? 'development';

const envConfig: Record<
  AppEnv,
  { suffix: string; name: string; apiBaseUrl: string }
> = {
  development: {
    suffix: '.dev',
    name: 'Séréndeva Dev',
    // The API's default dev port (apps/api PORT=3001). env.ts appends /api/v1 and swaps
    // localhost for 10.0.2.2 on the Android emulator; a physical device needs
    // EXPO_PUBLIC_API_URL instead (see .env.example).
    apiBaseUrl: 'http://localhost:3001',
  },
  staging: {
    suffix: '.staging',
    name: 'Séréndeva Staging',
    apiBaseUrl: 'https://staging-api.serendeva.com',
  },
  production: {
    suffix: '',
    name: 'Séréndeva',
    apiBaseUrl: 'https://api.serendeva.com',
  },
};

const env = envConfig[APP_ENV];

const config: ExpoConfig = {
  name: env.name,
  slug: 'serendeva-mobile',
  scheme: 'serendeva',
  version: '0.1.0',
  orientation: 'portrait',
  // New Architecture (Fabric + TurboModules/JSI) is default-on in SDK 57+;
  // no config flag needed (removed from ExpoConfig in this SDK).
  ios: {
    bundleIdentifier: `com.serendeva.mobile${env.suffix}`,
    supportsTablet: false,
  },
  android: {
    package: `com.serendeva.mobile${env.suffix}`,
  },
  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    // Add capability plugins as native modules land, e.g.:
    // ['expo-camera', { cameraPermission: 'Séréndeva uses the camera to capture garments and body scans.' }],
    // 'expo-updates',
  ],
  extra: {
    appEnv: APP_ENV,
    apiBaseUrl: env.apiBaseUrl,
  },
};

export default config;
