import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {
  refreshSession,
  useAuthStore,
} from '../../../src/features/auth/store/auth.store';
import { renderSignedInApp } from '../../helpers/app';
import { TEST_PASSWORD, type FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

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

const REFRESH_KEY = 'serendeva.auth.refreshToken';
const PUSH_TOKEN = 'ExponentPushToken[test-device-token-xxxxxxxx]';
const NEW_PASSWORD = 'a-brand-new-passphrase';
const GRANTED = {
  granted: true,
  canAskAgain: true,
  status: 'granted',
} as never;

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(label), text);
}

async function openForm(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByText('Ada Lovelace');
  await press('Change password');
  await screen.findByLabelText('Current password');
}

async function fill(current: string, next: string, again = next) {
  await type('Current password', current);
  await type('New password', next);
  await type('Confirm new password', again);
}

/** What the person typed, as the API was sent it. */
function sent(backend: FakeBackend): unknown[] {
  return backend
    .requests('POST', '/auth/change-password')
    .map(request => request.body);
}

// Changing the password from Profile, in the real App, over HTTP to a fake backend.
describe('change password', () => {
  beforeEach(() => {
    jest.mocked(isRunningInExpoGo).mockReturnValue(false);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(GRANTED);
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockResolvedValue({ data: PUSH_TOKEN, type: 'expo' });
  });

  describe('the Profile row', () => {
    it('is in the settings card of an account with a password', async () => {
      await renderSignedInApp();
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );

      expect(
        await screen.findByRole('button', { name: 'Change password' }),
      ).toBeOnTheScreen();
    });

    it('is not offered to a Google-only account, which has no password to change', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.account.hasPassword = false;
        },
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await screen.findByText('Ada Lovelace');
      // The account has to have been read before the row can be told to stay away.
      await screen.findByRole('button', { name: /^Body data & consent, / });

      // The consent and account queries have separate observers; wait for the account
      // observer's render instead of assuming they update in the same frame.
      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'Change password' }),
        ).toBeNull(),
      );
    });
  });

  describe('checking the form before anything is sent', () => {
    it('asks for each field, in words', async () => {
      const backend = await renderSignedInApp();
      await openForm();

      await press('Change password');

      expect(
        await screen.findByText('Enter your current password.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Use at least 10 characters.')).toBeOnTheScreen();
      expect(sent(backend)).toEqual([]);
    });

    it('wants the confirmation to match', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      await fill(TEST_PASSWORD, NEW_PASSWORD, 'something else entirely');

      await press('Change password');

      expect(
        await screen.findByText('Passwords do not match.'),
      ).toBeOnTheScreen();
      expect(sent(backend)).toEqual([]);
    });

    it('wants a password that differs from the current one, without asking the server', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      await fill(TEST_PASSWORD, TEST_PASSWORD);

      await press('Change password');

      expect(
        await screen.findByText(
          'Choose a password different from your current one.',
        ),
      ).toBeOnTheScreen();
      expect(sent(backend)).toEqual([]);
    });
  });

  describe('when the current password is wrong', () => {
    it('says so, keeps the form and the session, and does not treat the 403 as an expired session', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      const refreshes = backend.requests('POST', '/auth/refresh').length;
      await fill('not-my-password', NEW_PASSWORD);

      await press('Change password');

      expect(
        await screen.findByText('That isn’t your current password.'),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Current password')).toBeOnTheScreen();
      expect(screen.getByLabelText('New password')).toHaveDisplayValue(
        NEW_PASSWORD,
      );
      expect(useAuthStore.getState().status).toBe('authenticated');
      expect(backend.requests('POST', '/auth/refresh')).toHaveLength(refreshes);
      expect(backend.state.account.password).toBe(TEST_PASSWORD);
    });

    it('goes away as soon as the person edits a field', async () => {
      await renderSignedInApp();
      await openForm();
      await fill('not-my-password', NEW_PASSWORD);
      await press('Change password');
      await screen.findByText('That isn’t your current password.');

      await type('Current password', TEST_PASSWORD);

      expect(
        screen.queryByText('That isn’t your current password.'),
      ).toBeNull();
    });
  });

  describe('other refusals', () => {
    it.each([
      [
        'wrong guesses piling up',
        fail(429, 'REAUTH_RATE_LIMITED'),
        'Too many tries. Wait a moment and try again.',
      ],
      [
        'the hourly limit',
        fail(429, 'RATE_LIMITED'),
        'You’ve tried too many times. Please wait an hour, then try again.',
      ],
      [
        'the server saying nothing changed',
        fail(400, 'PASSWORD_UNCHANGED'),
        'Choose a password different from your current one.',
      ],
    ])('words %s', async (_name, refusal, wording) => {
      const backend = await renderSignedInApp();
      await openForm();
      backend.fail('POST /auth/change-password', refusal);
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');

      expect(await screen.findByText(wording)).toBeOnTheScreen();
    });

    it('says the connection is the problem when it cannot reach the server', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      backend.fail('POST /auth/change-password', 'network');
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Current password')).toBeOnTheScreen();
    });
  });

  describe('when it works', () => {
    it('sends only the two passwords, confirms in words, and goes back to Profile', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');

      expect(
        await screen.findByText(
          'Password changed. Your other devices will be asked to sign in again.',
        ),
      ).toBeOnTheScreen();
      expect(sent(backend)).toEqual([
        { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD },
      ]);
      expect(backend.state.account.password).toBe(NEW_PASSWORD);

      await press('Done');

      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    });

    it('replaces the stored session, so the next refresh works instead of signing the person out', async () => {
      const backend = await renderSignedInApp();
      await openForm();
      const before = await SecureStore.getItemAsync(REFRESH_KEY);
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');
      await screen.findByText(/^Password changed\./);

      const after = await SecureStore.getItemAsync(REFRESH_KEY);
      expect(after).not.toBe(before);
      expect(useAuthStore.getState().accessToken).toBe('access-3');

      // The old refresh token is dead on the server; only the new one is accepted.
      await act(async () => {
        await refreshSession();
      });
      expect(backend.requests('POST', '/auth/refresh').at(-1)?.body).toEqual({
        refreshToken: after,
      });
      expect(useAuthStore.getState().status).toBe('authenticated');
    });

    it('registers this phone for pushes again, because the API dropped its token', async () => {
      const backend = await renderSignedInApp();
      await waitFor(() =>
        expect(backend.state.pushTokens.has(PUSH_TOKEN)).toBe(true),
      );
      await openForm();
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');

      await waitFor(() => {
        const registrations = backend.requests(
          'POST',
          '/notifications/push-tokens',
        );
        expect(registrations).toHaveLength(2);
        // With the new session, not the old one.
        expect(registrations.at(-1)?.headers.Authorization).toBe(
          'Bearer access-3',
        );
      });
      expect(backend.state.pushTokens.has(PUSH_TOKEN)).toBe(true);
    });

    it('does not turn pushes back on for a person who had switched them off', async () => {
      await SecureStore.setItemAsync('serendeva.push.optout.usr_1', '1');
      const backend = await renderSignedInApp();
      await openForm();
      await fill(TEST_PASSWORD, NEW_PASSWORD);

      await press('Change password');
      await screen.findByText(/^Password changed\./);

      expect(await SecureStore.getItemAsync('serendeva.push.token')).toBeNull();
      expect(backend.requests('POST', '/notifications/push-tokens')).toEqual(
        [],
      );
    });

    it('shows the Notifications row as off, not on, if the phone could not be registered again', async () => {
      const backend = await renderSignedInApp();
      await waitFor(() =>
        expect(backend.state.pushTokens.has(PUSH_TOKEN)).toBe(true),
      );
      jest
        .mocked(Notifications.getExpoPushTokenAsync)
        .mockRejectedValue(new Error('no network'));
      await openForm();
      await fill(TEST_PASSWORD, NEW_PASSWORD);
      await press('Change password');
      await screen.findByText(/^Password changed\./);
      await press('Done');

      expect(
        await screen.findByRole('button', { name: 'Notifications, Off' }),
      ).toBeOnTheScreen();
    });
  });
});
