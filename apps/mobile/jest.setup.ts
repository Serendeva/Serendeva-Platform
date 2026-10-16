import { cleanup } from '@testing-library/react-native';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import { queryClient } from './src/core/infrastructure/cache/queryClient';

// The real SafeAreaProvider renders nothing until native code reports the insets, which
// never happens under Jest — every screen would silently be missing from the tree.
// This is the mock the library ships for exactly that reason.
jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

// In-memory stand-in for the device keychain. Tests reach it through `expo-secure-store`
// exactly as the app does; the store is emptied before every test.
const mockSecureItems = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(
    async (key: string) => mockSecureItems.get(key) ?? null,
  ),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureItems.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureItems.delete(key);
  }),
}));

// TanStack Query garbage-collects unused cache entries on a 5-minute timer. A timer left
// pending at the end of a run keeps the Jest process alive for those 5 minutes, so tests
// never schedule one. Retries are off so a failing request fails the test immediately.
queryClient.setDefaultOptions({
  queries: {
    ...queryClient.getDefaultOptions().queries,
    retry: false,
    gcTime: Infinity,
  },
  mutations: { gcTime: Infinity },
});

// React Native's FormData accepts a local file as { uri, name, type }; Node's (which Jest
// runs on) would turn that into the string "[object Object]". This stand-in records the
// parts as given, the way React Native would send them.
class TestFormData {
  readonly parts: [string, unknown][] = [];

  append(name: string, value: unknown): void {
    this.parts.push([name, value]);
  }

  get(name: string): unknown {
    return this.parts.find(([key]) => key === name)?.[1] ?? null;
  }
}
global.FormData = TestFormData as unknown as typeof FormData;

// Native photo picker and resizer. Tests that add a photo set what they return.
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: { manipulate: jest.fn() },
}));

beforeEach(() => {
  mockSecureItems.clear();
});

// Unmount first, THEN empty the cache. The other way round, screens still on screen
// immediately refetch what was cleared, and those stray requests land in the next test.
afterEach(async () => {
  await cleanup();
  queryClient.clear();
});
