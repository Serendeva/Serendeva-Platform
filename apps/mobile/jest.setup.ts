import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import { queryClient } from './src/core/infrastructure/cache/queryClient';
import { mockWardrobeControls } from './src/features/wardrobe/api/wardrobe.mock';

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

// The wardrobe's mock data source imitates network latency for the benefit of people
// looking at the app; tests want its answers immediately.
mockWardrobeControls.setLatency(0);

beforeEach(() => {
  mockSecureItems.clear();
  mockWardrobeControls.reset();
});
