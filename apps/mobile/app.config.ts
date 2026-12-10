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

// The web app's host, set when building (e.g. WEB_HOST=app.example.com). The emailed reset and
// verification links are `https://<host>/reset-password?...`; with a host here the app claims them as
// verified links (iOS Universal Links, Android App Links, which also need the web host to serve
// `apple-app-site-association` and `assetlinks.json`). Without one the app claims none.
const WEB_HOST = process.env.WEB_HOST;
const LINK_PATHS = ['/reset-password', '/verify-email'] as const;

const config: ExpoConfig = {
  name: env.name,
  slug: 'serendeva-mobile',
  scheme: 'serendeva',
  version: '0.1.0',
  orientation: 'portrait',
  // Follow the phone's light/dark setting. Without this the OS reports light to the app (in Expo Go
  // too) and the dark theme never shows. A generated ios/ or android/ folder needs a prebuild to pick it up.
  userInterfaceStyle: 'automatic',
  // The Sé mark (docs/brand/logo/README.md): a full-bleed 1024 px square with no transparency; the OS rounds it.
  icon: './assets/icon.png',
  // New Architecture (Fabric + TurboModules/JSI) is default-on in SDK 57+;
  // no config flag needed (removed from ExpoConfig in this SDK).
  ios: {
    bundleIdentifier: `com.serendeva.mobile${env.suffix}`,
    supportsTablet: false,
    associatedDomains: WEB_HOST ? [`applinks:${WEB_HOST}`] : undefined,
  },
  android: {
    package: `com.serendeva.mobile${env.suffix}`,
    // Adaptive icon: the launcher masks the layers, so the mark sits inside the central safe zone of the
    // foreground. The monochrome layer is the one-colour mark that Android 13+ tints for themed icons.
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon-foreground.png',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
      backgroundColor: '#000000',
    },
    // Needed for "Take photo": without it the runtime camera prompt is always refused.
    permissions: ['android.permission.CAMERA'],
    // expo-image-picker declares this for video capture, which the app never does.
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
    intentFilters: WEB_HOST
      ? [
          {
            action: 'VIEW',
            autoVerify: true,
            data: LINK_PATHS.map(pathPrefix => ({
              scheme: 'https',
              host: WEB_HOST,
              pathPrefix,
            })),
            category: ['BROWSABLE', 'DEFAULT'],
          },
        ]
      : undefined,
  },
  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    'expo-asset',
    '@react-native-community/datetimepicker',
    // Remote push needs credentials that are not in this repo: APNs (a paid Apple Developer account)
    // and, on Android, FCM -- `android.googleServicesFile` from the Firebase project, via EAS. Until
    // they exist the app asks Expo for no token successfully and simply runs without pushes.
    'expo-notifications',
    [
      'expo-image-picker',
      {
        cameraPermission:
          'Séréndeva uses the camera to photograph clothes and take body photos to create your avatar.',
        photosPermission:
          'Séréndeva uses selected photos to add clothes to your wardrobe and create your avatar.',
        microphonePermission: false,
      },
    ],
    // Add capability plugins as native modules land, e.g.:
    // ['expo-camera', { cameraPermission: 'Séréndeva uses the camera to capture garments and body scans.' }],
    // 'expo-updates',
  ],
  extra: {
    appEnv: APP_ENV,
    webOrigin: WEB_HOST ? `https://${WEB_HOST}` : undefined,
    apiBaseUrl: env.apiBaseUrl,
    eas: {
      projectId: '67cf0e89-cb3a-4adc-ba6d-a7c438d6062f',
    },
  },
};

export default config;
