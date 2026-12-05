import { cleanup } from '@testing-library/react-native';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import { queryClient } from './src/core/infrastructure/cache/queryClient';

// The real SafeAreaProvider renders nothing until native code reports the insets, which
// never happens under Jest — every screen would silently be missing from the tree.
// This is the mock the library ships for exactly that reason.
jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

// Font loading is native and asynchronous; here the fonts are simply "loaded" and the app
// renders at once. Everything else in expo-font stays real (icon libraries use it). A test
// of the failure path overrides `useFonts` for its own duration.
jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: jest.fn(() => [true, null]),
}));
// The font packages are font-file references (require('./x.ttf')) that Jest has no use for.
jest.mock('@expo-google-fonts/inter', () => ({
  Inter_400Regular: 1,
  Inter_500Medium: 2,
  Inter_600SemiBold: 3,
}));
jest.mock('@expo-google-fonts/playfair-display', () => ({
  PlayfairDisplay_600SemiBold: 4,
  PlayfairDisplay_700Bold: 5,
}));

// Reanimated needs its native worklets runtime, which Jest has none of (importing it throws).
// This stand-in runs animated styles once and never animates, which is all the components
// need; `useReducedMotion` is a jest.fn so a test can switch the setting. (Gesture Handler
// detects Reanimated and wraps its components, hence `createAnimatedComponent`.)
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const identity = <T>(value: T): T => value;
  const Easing = { linear: identity, inOut: identity, ease: identity };
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: identity },
    Easing,
    useReducedMotion: jest.fn(() => false),
    useSharedValue: <T>(initial: T) => ({ value: initial }),
    useAnimatedStyle: (factory: () => object) => factory(),
    withRepeat: identity,
    withTiming: identity,
    cancelAnimation: jest.fn(),
  };
});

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

// Node's FormData (which Jest runs on) would turn a non-Blob part into the string "[object Object]".
// This stand-in records the parts as given. Local files go in as expo-file-system `File`s (see
// src/core/api/filePart.ts): Expo SDK 57's fetch cannot encode React Native's { uri, name, type }.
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

// The 3D scene needs a GPU (expo-gl), which Jest does not have. Its stand-in renders a plain
// view naming the model it was given and reports itself ready, as the real one does once the
// model is placed; everything around it (download, gestures, states) runs for real.
jest.mock('./src/core/capabilities/models/ModelScene', () => {
  const { createElement, useEffect } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    AvatarScene: ({
      modelUri,
      onReady,
    }: {
      modelUri: string;
      onReady?: () => void;
    }) => {
      useEffect(() => onReady?.(), [onReady]);
      return createElement(View, {
        accessibilityLabel: `3D scene: ${modelUri}`,
      });
    },
  };
});

// Socket.io: no server exists in tests (or yet, in the API). Each io() call returns a fake
// socket that a test drives as the server would — accept, refuse, emit — through
// __tests__/helpers/socket.ts.
const mockSockets: unknown[] = [];
jest.mock('socket.io-client', () => {
  type MockHandler = (...args: unknown[]) => void;
  class FakeSocket {
    readonly handlers = new Map<string, Set<MockHandler>>();
    connected = false;
    active = false;
    connectCalls = 0;
    readonly url: string;
    readonly options: Record<string, unknown>;
    constructor(mockUrl: string, mockOptions: Record<string, unknown>) {
      this.url = mockUrl;
      this.options = mockOptions;
    }
    on(event: string, handler: MockHandler): this {
      const set = this.handlers.get(event) ?? new Set<MockHandler>();
      set.add(handler);
      this.handlers.set(event, set);
      return this;
    }
    removeAllListeners(): this {
      this.handlers.clear();
      return this;
    }
    connect(): this {
      this.active = true;
      this.connectCalls += 1;
      return this;
    }
    disconnect(): this {
      const wasConnected = this.connected;
      this.connected = false;
      this.active = false;
      if (wasConnected) this.fire('disconnect', 'io client disconnect');
      return this;
    }
    fire(event: string, ...args: unknown[]): void {
      for (const handler of [...(this.handlers.get(event) ?? [])])
        handler(...args);
    }
  }
  return {
    io: jest.fn((mockUrl: string, mockOptions: Record<string, unknown>) => {
      const socket = new FakeSocket(mockUrl, mockOptions);
      mockSockets.push(socket);
      return socket;
    }),
  };
});
(global as unknown as { mockSockets: unknown[] }).mockSockets = mockSockets;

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

// The phone's date and time picker: a plain view carrying its props, so a test can read the
// value and call `onChange` the way the native control would. Android's dialog is not exercised.
jest.mock('@react-native-community/datetimepicker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      React.createElement(View, props),
    DateTimePickerAndroid: { open: jest.fn() },
  };
});
// Push notifications: the module is loaded on demand and never in Expo Go. Tests decide what the
// phone answers (`getPermissionsAsync`, `getExpoPushTokenAsync`) and fire taps through the captured
// response listener (`global.mockPushResponseListeners`).
const mockPushResponseListeners: ((response: unknown) => void)[] = [];
(
  global as unknown as { mockPushResponseListeners: unknown[] }
).mockPushResponseListeners = mockPushResponseListeners;
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(
    (listener: (response: unknown) => void) => {
      mockPushResponseListeners.push(listener);
      return { remove: jest.fn() };
    },
  ),
}));

// File system: an in-memory set of files under a fake cache directory, so tests can check
// what was downloaded and that body photos were deleted.
const mockFiles = new Set<string>();
jest.mock('expo-file-system', () => {
  const cache = { uri: 'file:///cache/' };
  const join = (parts: (string | { uri: string })[]): string =>
    parts
      .map((part, i) => {
        const raw = typeof part === 'string' ? part : part.uri;
        return i === 0
          ? raw.replace(/\/+$/, '')
          : raw.replace(/^\/+|\/+$/g, '');
      })
      .join('/');
  class MockFile {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get exists(): boolean {
      return mockFiles.has(this.uri);
    }
    delete(): void {
      mockFiles.delete(this.uri);
    }
    get size(): number {
      return this.exists ? 24 : 0;
    }
    open(): {
      readBytes: (length: number) => Promise<Uint8Array>;
      readBytesSync: (length: number) => Uint8Array;
      close: () => void;
    } {
      if (!this.exists) throw new Error('File does not exist');
      // A GLB 2 header declaring a 24-byte file, which is what `size` reports.
      const header = (length: number): Uint8Array =>
        new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 24, 0, 0, 0]).slice(
          0,
          length,
        );
      return {
        readBytes: async length => header(length),
        readBytesSync: header,
        close: () => undefined,
      };
    }
    moveSync(target: MockFile): void {
      if (!this.exists) throw new Error('File does not exist');
      mockFiles.delete(this.uri);
      this.uri = target.uri;
      mockFiles.add(this.uri);
    }
    static downloadFileAsync = jest.fn(
      async (_url: string, destination: MockFile) => {
        mockFiles.add(destination.uri);
        return destination;
      },
    );
  }
  class MockDirectory {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = `${join(parts)}/`;
    }
    get exists(): boolean {
      return true;
    }
    create(): void {}
    list(): MockFile[] {
      return [...mockFiles]
        .filter(
          uri =>
            uri.startsWith(this.uri) &&
            !uri.slice(this.uri.length).includes('/'),
        )
        .map(uri => new MockFile(uri));
    }
  }
  return {
    File: MockFile,
    Directory: MockDirectory,
    Paths: { cache },
    FileMode: { ReadOnly: 'r' },
  };
});

/** Test access to the fake file system's contents (see __tests__/helpers/files.ts). */
(global as unknown as { mockFiles: Set<string> }).mockFiles = mockFiles;

beforeEach(() => {
  mockSecureItems.clear();
  mockFiles.clear();
  mockSockets.length = 0;
});

// Unmount first, THEN empty the cache. The other way round, screens still on screen
// immediately refetch what was cleared, and those stray requests land in the next test.
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  // Banners belong to the test that raised them.
  jest
    .requireActual<
      typeof import('./src/core/capabilities/notifications/inAppNotifications')
    >('./src/core/capabilities/notifications/inAppNotifications')
    .clearNotifications();
});
