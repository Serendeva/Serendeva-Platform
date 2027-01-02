import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Alert, StyleSheet, type AlertButton } from 'react-native';
import App from '../../../App';
import { fonts } from '../../../src/design-system';
import { resetAuthForTests } from '../../../src/features/auth/store/auth.store';
import { fakeBackend } from '../../helpers/backend';
import {
  bodyOf,
  fail,
  mockFetch,
  ok,
  respond,
  type FakeResponse,
  type FetchMock,
} from '../../helpers/http';

const REFRESH_KEY = 'serendeva.auth.refreshToken';
const USER_KEY = 'serendeva.auth.user';

const USER = {
  id: 'usr_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
};
const SESSION = {
  user: USER,
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
};

type Handler = (body: unknown) => FakeResponse;

/** Routes fetch by "METHOD /path" so each test states only the endpoints it expects to be hit. */
function serve(fetchMock: FetchMock, routes: Record<string, Handler>): void {
  fetchMock.mockImplementation(async (url, init) => {
    const path = url.replace(/^.*\/api\/v1/, '');
    const handler = routes[`${init.method} ${path}`];
    if (!handler) throw new Error(`Unexpected request: ${init.method} ${path}`);
    return handler(init.body ? bodyOf(init) : undefined);
  });
}

function requestsTo(fetchMock: FetchMock, path: string): unknown[] {
  return fetchMock.mock.calls
    .filter(([url]) => url.endsWith(path))
    .map(([, init]) => (init.body ? bodyOf(init) : undefined));
}

/** The first screen of the signed-in app. */
function wardrobeScreen() {
  return screen.findByRole('header', { name: 'Wardrobe' });
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}

async function press(name: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name }));
}

// Drives the real App — providers, navigators, screens, session store and API client —
// with only the network and the device keychain faked.
describe('auth flow', () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = mockFetch();
    resetAuthForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('signing in', () => {
    it('shows the sign-in screen on a fresh install', async () => {
      await render(<App />);

      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
      expect(screen.queryByRole('header', { name: 'Wardrobe' })).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('signs in, opens the app, and keeps the session for next launch', async () => {
      serve(fetchMock, { 'POST /auth/login': () => ok(SESSION) });
      await render(<App />);
      await screen.findByText('Welcome back.');

      await type('Email', '  Ada@Example.com ');
      await type('Password', 'SecureP@ss123');
      await press('Sign in');

      expect(await wardrobeScreen()).toBeOnTheScreen();
      expect(screen.queryByText('Welcome back.')).toBeNull();
      expect(requestsTo(fetchMock, '/auth/login')).toEqual([
        { email: 'ada@example.com', password: 'SecureP@ss123' },
      ]);
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBe('refresh-1');
    });

    it('points out missing fields without calling the API', async () => {
      await render(<App />);
      await screen.findByText('Welcome back.');

      await press('Sign in');

      expect(
        screen.getByText('Enter a valid email address.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Enter your password.')).toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('explains wrong credentials and clears the message once the user edits', async () => {
      serve(fetchMock, {
        'POST /auth/login': () =>
          fail(401, 'AUTH_INVALID_CREDENTIALS', 'Invalid email or password.'),
      });
      await render(<App />);
      await screen.findByText('Welcome back.');

      await type('Email', 'ada@example.com');
      await type('Password', 'wrong-password');
      await press('Sign in');

      expect(
        await screen.findByText('Incorrect email or password.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Welcome back.')).toBeOnTheScreen();
      // A wrong password must not be mistaken for an expired session and trigger a refresh.
      expect(requestsTo(fetchMock, '/auth/refresh')).toEqual([]);

      await type('Password', 'another-try');
      expect(screen.queryByText('Incorrect email or password.')).toBeNull();
    });

    it('says plainly when the account is suspended (#310)', async () => {
      serve(fetchMock, {
        'POST /auth/login': () =>
          fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended.'),
      });
      await render(<App />);
      await screen.findByText('Welcome back.');

      await type('Email', 'ada@example.com');
      await type('Password', 'SecureP@ss123');
      await press('Sign in');

      expect(
        await screen.findByText(
          'This account is suspended, so it can’t sign in.',
        ),
      ).toBeOnTheScreen();
      expect(screen.getByText('Welcome back.')).toBeOnTheScreen();
    });

    it('tells the user when the server cannot be reached', async () => {
      fetchMock.mockRejectedValue(new TypeError('Network request failed'));
      await render(<App />);
      await screen.findByText('Welcome back.');

      await type('Email', 'ada@example.com');
      await type('Password', 'SecureP@ss123');
      await press('Sign in');

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
    });

    it('lets the password be revealed and hidden again', async () => {
      await render(<App />);
      await screen.findByText('Welcome back.');

      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(
        true,
      );
      await press('Show Password');
      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(
        false,
      );
      await press('Hide Password');
      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(
        true,
      );
    });
  });

  describe('creating an account', () => {
    async function openRegister(): Promise<void> {
      await render(<App />);
      await screen.findByText('Welcome back.');
      await fireEvent.press(
        screen.getByRole('link', { name: 'Create account' }),
      );
      await screen.findByText('Create your account');
    }

    async function fillRegister(
      overrides: Record<string, string> = {},
    ): Promise<void> {
      const values: Record<string, string> = {
        'First name': 'Ada',
        'Last name': 'Lovelace',
        Email: 'ada@example.com',
        Password: 'SecureP@ss123',
        'Confirm password': 'SecureP@ss123',
        ...overrides,
      };
      for (const [label, text] of Object.entries(values))
        await type(label, text);
    }

    it('registers, opens the app, and sends only the fields the API accepts', async () => {
      serve(fetchMock, {
        'POST /auth/register': () =>
          respond(201, { success: true, data: SESSION }),
      });
      await openRegister();
      await fillRegister();
      await press('Create account');

      expect(await wardrobeScreen()).toBeOnTheScreen();
      expect(requestsTo(fetchMock, '/auth/register')).toEqual([
        {
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          password: 'SecureP@ss123',
        },
      ]);
    });

    it('catches mismatched passwords before calling the API', async () => {
      await openRegister();
      await fillRegister({ 'Confirm password': 'SecureP@ss124' });
      await press('Create account');

      expect(screen.getByText('Passwords do not match.')).toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('shows an already-registered email on the email field', async () => {
      serve(fetchMock, {
        'POST /auth/register': () => fail(409, 'USER_EMAIL_EXISTS'),
      });
      await openRegister();
      await fillRegister();
      await press('Create account');

      expect(
        await screen.findByText(/An account with this email already exists/),
      ).toBeOnTheScreen();
      expect(screen.getByText('Create your account')).toBeOnTheScreen();
    });

    it('goes back to sign-in from the footer link', async () => {
      await openRegister();
      await fireEvent.press(screen.getByRole('link', { name: 'Sign in' }));
      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
    });
  });

  describe('returning user', () => {
    beforeEach(async () => {
      await SecureStore.setItemAsync(REFRESH_KEY, 'refresh-1');
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(USER));
    });

    it('opens straight into the app, without flashing the sign-in screen first', async () => {
      // A working backend, except that the session refresh waits until released.
      const backend = fakeBackend(fetchMock);
      const answer = fetchMock.getMockImplementation();
      let releaseRefresh: () => void = () => undefined;
      const refreshReleased = new Promise<void>(
        resolve => (releaseRefresh = resolve),
      );
      fetchMock.mockImplementation(async (url, init) => {
        if (url.endsWith('/auth/refresh')) await refreshReleased;
        if (!answer) throw new Error('fake backend not installed');
        return answer(url, init);
      });

      await render(<App />);

      // While the stored session is being checked, neither stack is on screen.
      expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
      expect(screen.queryByText('Welcome back.')).toBeNull();

      await act(async () => releaseRefresh());

      expect(await wardrobeScreen()).toBeOnTheScreen();
      expect(screen.queryByText('Welcome back.')).toBeNull();
      expect(backend.requests('POST', '/auth/refresh')).toHaveLength(1);
    });

    it('returns to sign-in when the stored session has expired', async () => {
      serve(fetchMock, {
        'POST /auth/refresh': () => fail(401, 'AUTH_REFRESH_TOKEN_INVALID'),
      });

      await render(<App />);

      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
    });

    it('signs out from Profile after confirmation, revoking the token', async () => {
      serve(fetchMock, {
        'POST /auth/refresh': () =>
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
        'POST /auth/logout': () => respond(200, { success: true }),
      });
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);

      await render(<App />);
      await wardrobeScreen();
      await fireEvent.press(screen.getByText('Profile'));

      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      expect(screen.getByText('ada@example.com')).toBeOnTheScreen();

      await press('Sign out');
      // Nothing happens until the user confirms.
      expect(requestsTo(fetchMock, '/auth/logout')).toEqual([]);

      const buttons = alert.mock.calls[0]?.[2] as AlertButton[];
      const confirm = buttons.find(button => button.style === 'destructive');
      await act(async () => confirm?.onPress?.());

      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
      expect(requestsTo(fetchMock, '/auth/logout')).toEqual([
        { refreshToken: 'refresh-2' },
      ]);
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
    });

    it('offers to resend the confirmation email to an unverified user', async () => {
      await SecureStore.setItemAsync(
        USER_KEY,
        JSON.stringify({ ...USER, isVerified: false }),
      );
      serve(fetchMock, {
        'POST /auth/refresh': () =>
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
        'POST /auth/resend-verification': () => respond(200, { success: true }),
      });

      await render(<App />);
      await wardrobeScreen();
      await fireEvent.press(screen.getByText('Profile'));
      const title = await screen.findByRole('header', {
        name: 'Confirm your email',
      });
      // The kit's semibold face, not a weight the loaded Inter files cannot draw.
      expect(StyleSheet.flatten(title.props.style)).toMatchObject({
        fontFamily: fonts.semiBold,
      });
      expect(StyleSheet.flatten(title.props.style)).not.toHaveProperty(
        'fontWeight',
      );

      await press('Resend email');

      expect(
        await screen.findByText('We sent a new link to ada@example.com.'),
      ).toBeOnTheScreen();
      const resend = fetchMock.mock.calls.find(([url]) =>
        url.endsWith('/auth/resend-verification'),
      );
      expect(
        (resend?.[1].headers as Record<string, string>).Authorization,
      ).toBe('Bearer access-2');
    });

    it('does not show the confirmation notice to a verified user', async () => {
      serve(fetchMock, {
        'POST /auth/refresh': () =>
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
      });

      await render(<App />);
      await wardrobeScreen();
      await fireEvent.press(screen.getByText('Profile'));
      await screen.findByText('Ada Lovelace');

      expect(screen.queryByText('Confirm your email')).toBeNull();
    });
  });
});
