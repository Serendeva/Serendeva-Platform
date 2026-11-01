import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Alert, Linking, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR, type FakeBackend } from '../../helpers/backend';
import { acceptConnection, dropConnection } from '../../helpers/socket';

// The tests run without an app config; a build has the EAS project Expo issues push tokens for.
jest.mock('expo-constants', () => {
  const actual = jest.requireActual<{ default: Record<string, unknown> }>(
    'expo-constants',
  );
  return {
    __esModule: true,
    default: {
      ...actual.default,
      expoConfig: {
        version: '0.1.0',
        extra: { eas: { projectId: 'test-project' } },
      },
    },
  };
});

jest.mock('expo', () => ({
  ...jest.requireActual<object>('expo'),
  isRunningInExpoGo: jest.fn(() => false),
}));

const TOKEN = 'ExponentPushToken[test-device-token-xxxxxxxx]';
const TAP = 'expo.modules.notifications.actions.DEFAULT';
const OPT_OUT_KEY = 'serendeva.push.optout.usr_1';
const TOKEN_KEY = 'serendeva.push.token';

const notifications = jest.mocked(Notifications);
const expoGo = jest.mocked(isRunningInExpoGo);

const UNDETERMINED = {
  granted: false,
  canAskAgain: true,
  status: 'undetermined',
} as never;
const GRANTED = {
  granted: true,
  canAskAgain: true,
  status: 'granted',
} as never;
const DENIED = {
  granted: false,
  canAskAgain: false,
  status: 'denied',
} as never;

function listeners(): ((response: unknown) => void)[] {
  return (global as unknown as { mockPushResponseListeners: never[] })
    .mockPushResponseListeners;
}

/** A tap on a push whose `data` is what the API sends. */
function tapOn(data: unknown, actionIdentifier = TAP): unknown {
  return {
    actionIdentifier,
    notification: { request: { identifier: 'n1', content: { data } } },
  };
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function openProfile(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByRole('header', { name: 'Profile' });
}

const pushRequests = (backend: FakeBackend, method: string) =>
  backend.requests(method, '/notifications/push-tokens');

async function confirmSignOut(): Promise<void> {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await press('Sign out');
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  await act(async () =>
    buttons.find(b => b.style === 'destructive')?.onPress?.(),
  );
}

// Push notifications in the real App: what the phone answers is faked, and so is the network.
describe('push notifications', () => {
  beforeEach(async () => {
    listeners().length = 0;
    expoGo.mockReturnValue(false);
    notifications.getPermissionsAsync.mockResolvedValue(UNDETERMINED);
    notifications.requestPermissionsAsync.mockResolvedValue(GRANTED);
    notifications.getExpoPushTokenAsync.mockResolvedValue({
      type: 'expo',
      data: TOKEN,
    });
    notifications.getLastNotificationResponse.mockReturnValue(null);
    await SecureStore.deleteItemAsync(OPT_OUT_KEY);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('at launch', () => {
    it('asks for nothing and registers nothing before the person has allowed pushes', async () => {
      const backend = await renderSignedInApp();

      await waitFor(() =>
        expect(notifications.getPermissionsAsync).toHaveBeenCalled(),
      );
      expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
      expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
      expect(pushRequests(backend, 'POST')).toHaveLength(0);
    });

    it('registers this phone quietly when pushes are already allowed', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);

      const backend = await renderSignedInApp();

      await waitFor(() =>
        expect(pushRequests(backend, 'POST')).toHaveLength(1),
      );
      expect(pushRequests(backend, 'POST')[0]?.body).toEqual({
        token: TOKEN,
        platform: 'IOS',
      });
      expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
        projectId: expect.any(String),
      });
      expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it('stays off for an account that switched pushes off here', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
      await SecureStore.setItemAsync(OPT_OUT_KEY, '1');

      const backend = await renderSignedInApp();

      await waitFor(() =>
        expect(screen.getByRole('tab', { name: 'Profile' })).toBeOnTheScreen(),
      );
      expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
      expect(pushRequests(backend, 'POST')).toHaveLength(0);
    });

    it('does nothing in Expo Go, where remote push does not exist', async () => {
      expoGo.mockReturnValue(true);
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);

      const backend = await renderSignedInApp();

      await openProfile();
      expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
      expect(pushRequests(backend, 'POST')).toHaveLength(0);
    });

    it('carries on when the phone cannot give a token (no credentials, a simulator)', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
      notifications.getExpoPushTokenAsync.mockRejectedValue(
        new Error('no credentials'),
      );

      const backend = await renderSignedInApp();

      await waitFor(() =>
        expect(notifications.getExpoPushTokenAsync).toHaveBeenCalled(),
      );
      expect(pushRequests(backend, 'POST')).toHaveLength(0);
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });
  });

  describe('the Notifications row in Profile', () => {
    it('asks the phone once, when the person presses it, and then shows On', async () => {
      // Once allowed, the phone says so from then on.
      notifications.requestPermissionsAsync.mockImplementation(async () => {
        notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
        return GRANTED;
      });
      const backend = await renderSignedInApp();
      await openProfile();
      expect(
        await screen.findByRole('button', { name: 'Notifications, Off' }),
      ).toBeOnTheScreen();

      await press('Notifications, Off');

      expect(
        await screen.findByRole('button', { name: 'Notifications, On' }),
      ).toBeOnTheScreen();
      expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
      expect(pushRequests(backend, 'POST')[0]?.body).toEqual({
        token: TOKEN,
        platform: 'IOS',
      });
    });

    it('switches pushes off for this account: the API is told, and a relaunch does not undo it', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
      const backend = await renderSignedInApp();
      await openProfile();
      await press('Notifications, On');

      expect(
        await screen.findByRole('button', { name: 'Notifications, Off' }),
      ).toBeOnTheScreen();
      expect(pushRequests(backend, 'DELETE')[0]?.body).toEqual({
        token: TOKEN,
      });
      expect(await SecureStore.getItemAsync(OPT_OUT_KEY)).toBe('1');
      expect(await SecureStore.getItemAsync(TOKEN_KEY)).toBeNull();
    });

    it('sends a person who refused at the phone to Settings, and does not ask again', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(DENIED);
      const openSettings = jest
        .spyOn(Linking, 'openSettings')
        .mockResolvedValue();
      await renderSignedInApp();
      await openProfile();

      await press('Notifications, Blocked in Settings');

      expect(openSettings).toHaveBeenCalledTimes(1);
      expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it('stays off when the person refuses the phone’s question', async () => {
      notifications.requestPermissionsAsync.mockResolvedValue(DENIED);
      notifications.getPermissionsAsync
        .mockResolvedValueOnce(UNDETERMINED)
        .mockResolvedValueOnce(UNDETERMINED)
        .mockResolvedValue(DENIED);
      const backend = await renderSignedInApp();
      await openProfile();

      await press('Notifications, Off');

      expect(
        await screen.findByRole('button', {
          name: 'Notifications, Blocked in Settings',
        }),
      ).toBeOnTheScreen();
      expect(pushRequests(backend, 'POST')).toHaveLength(0);
    });

    it('says so when it could not be turned on', async () => {
      notifications.getExpoPushTokenAsync.mockRejectedValue(
        new Error('no credentials'),
      );
      await renderSignedInApp();
      await openProfile();

      await press('Notifications, Off');

      expect(
        await screen.findByText(
          /We couldn’t turn on notifications on this phone/,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Notifications, Off' }),
      ).toBeOnTheScreen();
    });

    it('gives up, and says so, when the phone never answers for a token', async () => {
      notifications.getExpoPushTokenAsync.mockReturnValue(
        new Promise(() => undefined),
      );
      await renderSignedInApp();
      await openProfile();
      jest.useFakeTimers();

      await press('Notifications, Off');
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });

      expect(
        await screen.findByText(
          /We couldn’t turn on notifications on this phone/,
        ),
      ).toBeOnTheScreen();
      jest.useRealTimers();
    });

    it('says it is not available where it cannot work, and does nothing when pressed', async () => {
      expoGo.mockReturnValue(true);
      await renderSignedInApp();
      await openProfile();

      await press('Notifications, Not available here');

      expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    });
  });

  describe('signing out', () => {
    it('stops this phone’s pushes first, while the session still works', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
      const backend = await renderSignedInApp();
      await waitFor(() =>
        expect(pushRequests(backend, 'POST')).toHaveLength(1),
      );
      await openProfile();

      await confirmSignOut();

      await screen.findByText('Welcome back.');
      const order = backend.requests().map(r => `${r.method} ${r.path}`);
      expect(
        order.indexOf('DELETE /notifications/push-tokens'),
      ).toBeGreaterThan(-1);
      expect(order.indexOf('DELETE /notifications/push-tokens')).toBeLessThan(
        order.indexOf('POST /auth/logout'),
      );
      expect(pushRequests(backend, 'DELETE')[0]?.body).toEqual({
        token: TOKEN,
      });
      expect(await SecureStore.getItemAsync(TOKEN_KEY)).toBeNull();
    });
  });

  describe('signing out with no network', () => {
    it('does not wait long for the API to hear that this phone is gone', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(GRANTED);
      const backend = await renderSignedInApp();
      await waitFor(() =>
        expect(pushRequests(backend, 'POST')).toHaveLength(1),
      );
      await openProfile();
      backend.fail('DELETE /notifications/push-tokens', 'hang');
      jest.useFakeTimers();

      await confirmSignOut();
      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });

      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
      jest.useRealTimers();
    });
  });

  describe('a push that arrives while the app is open', () => {
    const arriving = (data: unknown) =>
      ({ request: { identifier: 'n1', content: { data } } }) as never;

    async function foregroundHandler() {
      await waitFor(() =>
        expect(notifications.setNotificationHandler).toHaveBeenCalled(),
      );
      const [handler] =
        notifications.setNotificationHandler.mock.calls[0] ?? [];
      if (!handler) throw new Error('No handler was set');
      return handler.handleNotification;
    }

    it('is not shown a second time when the live connection already showed a banner for it', async () => {
      await renderSignedInApp();
      await acceptConnection();
      const handle = await foregroundHandler();

      await expect(
        handle(arriving({ type: 'avatar', targetId: 'av_1' })),
      ).resolves.toMatchObject({ shouldShowBanner: false });
    });

    it('is shown by the phone when the live connection shows nothing for it (today’s outfits)', async () => {
      await renderSignedInApp();
      await acceptConnection();
      const handle = await foregroundHandler();

      await expect(
        handle(arriving({ type: 'outfits', targetId: null })),
      ).resolves.toMatchObject({ shouldShowBanner: true });
    });

    it('is shown by the phone when the live connection is down', async () => {
      await renderSignedInApp();
      await acceptConnection();
      await dropConnection();
      const handle = await foregroundHandler();

      await expect(
        handle(arriving({ type: 'avatar', targetId: 'av_1' })),
      ).resolves.toMatchObject({ shouldShowBanner: true });
    });
  });

  describe('tapping a push', () => {
    async function ready(): Promise<void> {
      await renderSignedInApp();
      await waitFor(() => expect(listeners()).toHaveLength(1));
    }

    it('opens the Outfits tab for “today’s outfits are ready”', async () => {
      await ready();

      await act(async () =>
        listeners()[0]?.(tapOn({ type: 'outfits', targetId: null })),
      );

      expect(
        await screen.findByRole('header', { name: 'Outfits' }),
      ).toBeOnTheScreen();
    });

    it('opens the avatar for “your avatar is ready”', async () => {
      await ready();

      await act(async () =>
        listeners()[0]?.(tapOn({ type: 'avatar', targetId: 'av_1' })),
      );

      expect(await screen.findByText(/Your avatar/)).toBeOnTheScreen();
      expect(screen.queryByRole('header', { name: 'Wardrobe' })).toBeNull();
    });

    it('opens the Avatar tab on the outfit whose try-on finished', async () => {
      await renderSignedInApp({ avatar: READY_AVATAR });
      await waitFor(() => expect(listeners()).toHaveLength(1));

      await act(async () =>
        listeners()[0]?.(tapOn({ type: 'outfit', targetId: 'out_linen' })),
      );

      // Not just the tab: the outfit itself, which is not today's best match.
      expect(await screen.findByText('Linen weekend')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Close' })).toBeOnTheScreen();
    });

    it('ignores a tap that is not on the push itself, and data that is not ours', async () => {
      await ready();

      await act(async () =>
        listeners()[0]?.(
          tapOn({ type: 'avatar', targetId: 'av_1' }, 'some.other.action'),
        ),
      );
      await act(async () => listeners()[0]?.(tapOn({ nothing: 'here' })));

      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });

    it('opens the push that launched the app', async () => {
      notifications.getLastNotificationResponse.mockReturnValue(
        tapOn({ type: 'outfits', targetId: null }) as never,
      );

      await renderSignedInApp({ landsOnWardrobe: false });

      expect(
        await screen.findByRole('header', { name: 'Outfits' }),
      ).toBeOnTheScreen();
      expect(notifications.clearLastNotificationResponse).toHaveBeenCalled();
    });
  });
});
