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
  // Follow the phone's light/dark setting. Without this the OS reports light to the app (in Expo Go
  // too) and the dark theme never shows. A generated ios/ or android/ folder needs a prebuild to pick it up.
  userInterfaceStyle: 'automatic',
  // New Architecture (Fabric + TurboModules/JSI) is default-on in SDK 57+;
  // no config flag needed (removed from ExpoConfig in this SDK).
  ios: {
    bundleIdentifier: `com.serendeva.mobile${env.suffix}`,
    supportsTablet: false,
  },
  android: {
    package: `com.serendeva.mobile${env.suffix}`,
    // Needed for "Take photo": without it the runtime camera prompt is always refused.
    permissions: ['android.permission.CAMERA'],
    // expo-image-picker declares this for video capture, which the app never does.
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    'expo-asset',
    // Remote push needs credentials that are not in this repo: APNs (a paid Apple Developer account)
    // and, on Android, FCM -- `android.googleServicesFile` from the Firebase project, via EAS. Until
    // they exist the app asks Expo for no token successfully and simply runs without pushes.
    'expo-notifications',
    [
      'expo-image-picker',
      {
        cameraPermission:
          'Séréndeva uses the camera to photograph clothes for your wardrobe.',
        photosPermission:
          'Séréndeva uses your photos to add clothes to your wardrobe.',
        microphonePermission: false,
      },
    ],
    // Add capability plugins as native modules land, e.g.:
    // ['expo-camera', { cameraPermission: 'Séréndeva uses the camera to capture garments and body scans.' }],
    // 'expo-updates',
  ],
  extra: {
    appEnv: APP_ENV,
    apiBaseUrl: env.apiBaseUrl,
    eas: {
      projectId: '67cf0e89-cb3a-4adc-ba6d-a7c438d6062f',
    },
  },
};

export default config;
