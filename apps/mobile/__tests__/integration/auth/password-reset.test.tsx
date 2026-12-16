import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import App from '../../../App';
import { navigationRef } from '../../../src/core/navigation/navigationRef';
import { renderSignedInApp } from '../../helpers/app';
import { resetAuthForTests } from '../../../src/features/auth/store/auth.store';
import {
  bodyOf,
  fail,
  mockFetch,
  ok,
  type FakeResponse,
  type FetchMock,
} from '../../helpers/http';

/** What the API puts in the emailed link: 32 or more characters. */
const TOKEN = 'k9Qm2xVb7LpR4sTn1WcYzA6dEfGhJu0iOa3BvNe5XyM';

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

/** The app is opened by tapping a link in an email. */
function openedFrom(url: string): void {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(url);
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText(label), text);
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

// The recovery flows in the real App: asking for a link, and the two links that open it.
describe('password reset and email verification', () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = mockFetch();
    resetAuthForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('asking for a reset link', () => {
    it('sends the email and says the same whether or not an account exists', async () => {
      serve(fetchMock, { 'POST /auth/forgot-password': () => ok(undefined) });
      await render(<App />);
      await screen.findByText('Welcome back.');

      await press('Forgot your password?');
      await type('Email', '  Ada@Example.com ');
      await press('Send reset link');

      expect(await screen.findByText('Check your email.')).toBeOnTheScreen();
      expect(
        screen.getByText(/If there is an account for ada@example.com/),
      ).toBeOnTheScreen();
      expect(requestsTo(fetchMock, '/auth/forgot-password')).toEqual([
        { email: 'ada@example.com' },
      ]);
    });

    it('points out a bad address without calling the API', async () => {
      await render(<App />);
      await screen.findByText('Welcome back.');

      await press('Forgot your password?');
      await type('Email', 'not-an-email');
      await press('Send reset link');

      expect(
        await screen.findByText('Enter a valid email address.'),
      ).toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('says to wait when asked too often', async () => {
      serve(fetchMock, {
        'POST /auth/forgot-password': () =>
          fail(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests'),
      });
      await render(<App />);
      await screen.findByText('Welcome back.');

      await press('Forgot your password?');
      await type('Email', 'ada@example.com');
      await press('Send reset link');

      expect(await screen.findByText(/Too many attempts/)).toBeOnTheScreen();
    });

    it('goes back to sign in', async () => {
      await render(<App />);
      await screen.findByText('Welcome back.');

      await press('Forgot your password?');
      await fireEvent.press(
        await screen.findByRole('link', { name: 'Back to sign in' }),
      );

      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
    });
  });

  describe('the reset link', () => {
    const link = `serendeva://reset-password?email=ada%40example.com&token=${TOKEN}`;

    it('opens the app on a new-password form and then to sign in', async () => {
      openedFrom(link);
      serve(fetchMock, { 'POST /auth/reset-password': () => ok(undefined) });
      await render(<App />);

      expect(
        await screen.findByText('Choose a new password.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('For ada@example.com.')).toBeOnTheScreen();

      await type('New password', 'NewSecureP@ss1');
      await type('Confirm new password', 'NewSecureP@ss1');
      await press('Change password');

      expect(await screen.findByText('Password changed.')).toBeOnTheScreen();
      expect(requestsTo(fetchMock, '/auth/reset-password')).toEqual([
        {
          email: 'ada@example.com',
          token: TOKEN,
          newPassword: 'NewSecureP@ss1',
        },
      ]);

      await press('Sign in');
      expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
    });

    it('goes on into the app after signing in with the new password, and not back to the reset screen', async () => {
      openedFrom(link);
      serve(fetchMock, {
        'POST /auth/reset-password': () => ok(undefined),
        'POST /auth/login': () =>
          ok({
            user: {
              id: 'usr_1',
              email: 'ada@example.com',
              firstName: 'Ada',
              lastName: 'Lovelace',
              role: 'CONSUMER',
              isVerified: true,
            },
            accessToken: 'access-1',
            refreshToken: 'refresh-1',
          }),
        'GET /wardrobe/garments': () =>
          ok([], {
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          }),
        'GET /wardrobe/stats': () =>
          ok({ totalCount: 0, byCategory: {}, mostWorn: [] }),
      });
      await render(<App />);
      await screen.findByText('Choose a new password.');
      await type('New password', 'NewSecureP@ss1');
      await type('Confirm new password', 'NewSecureP@ss1');
      await press('Change password');
      await screen.findByText('Password changed.');

      await press('Sign in');
      await screen.findByText('Welcome back.');
      // The reset screen is gone from the stack, not just covered by the sign-in screen.
      expect(navigationRef.getRootState().routes.map(r => r.name)).toEqual([
        'Auth',
      ]);

      await type('Email', 'ada@example.com');
      await type('Password', 'NewSecureP@ss1');
      await press('Sign in');

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Password changed.')).toBeNull();
      expect(navigationRef.getRootState().routes.map(r => r.name)).toEqual([
        'Main',
      ]);
    });

    it('does not send a password that is too short or not confirmed', async () => {
      openedFrom(link);
      await render(<App />);
      await screen.findByText('Choose a new password.');

      await type('New password', 'short');
      await type('Confirm new password', 'short');
      await press('Change password');
      expect(
        await screen.findByText('Use at least 10 characters.'),
      ).toBeOnTheScreen();

      await type('New password', 'LongEnough1');
      await type('Confirm new password', 'Different1');
      await press('Change password');
      expect(
        await screen.findByText('Passwords do not match.'),
      ).toBeOnTheScreen();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('says an old link is old, without showing the code', async () => {
      openedFrom(link);
      serve(fetchMock, {
        'POST /auth/reset-password': () =>
          fail(401, 'AUTH_RESET_TOKEN_INVALID', 'Invalid token'),
      });
      await render(<App />);
      await screen.findByText('Choose a new password.');

      await type('New password', 'NewSecureP@ss1');
      await type('Confirm new password', 'NewSecureP@ss1');
      await press('Change password');

      expect(
        await screen.findByText(
          'This link has expired or was already used. Ask for a new one.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText('AUTH_RESET_TOKEN_INVALID')).toBeNull();
    });

    it('does not show a form for a link that is cut short', async () => {
      openedFrom(
        'serendeva://reset-password?email=ada%40example.com&token=abc',
      );
      await render(<App />);

      expect(
        await screen.findByText('This link isn’t complete.'),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('New password')).toBeNull();
    });
  });

  describe('the verification link when signed in', () => {
    const link = `serendeva://verify-email?email=ada%40example.com&token=${TOKEN}`;

    it('confirms the address, and Continue replaces that screen with the app instead of piling the app on top of it', async () => {
      openedFrom(link);
      await renderSignedInApp({ landsOnWardrobe: false });

      expect(await screen.findByText('Email confirmed.')).toBeOnTheScreen();
      await press('Continue');

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      expect(navigationRef.getRootState().routes.map(r => r.name)).toEqual([
        'Main',
      ]);
    });
  });

  describe('the verification link', () => {
    const link = `serendeva://verify-email?email=ada%40example.com&token=${TOKEN}`;

    it('confirms the address once, as soon as the app opens', async () => {
      openedFrom(link);
      serve(fetchMock, { 'POST /auth/verify-email': () => ok(undefined) });
      await render(<App />);

      expect(await screen.findByText('Email confirmed.')).toBeOnTheScreen();
      expect(requestsTo(fetchMock, '/auth/verify-email')).toEqual([
        { email: 'ada@example.com', token: TOKEN },
      ]);
    });

    it('says when the link no longer works', async () => {
      openedFrom(link);
      serve(fetchMock, {
        'POST /auth/verify-email': () =>
          fail(401, 'AUTH_VERIFICATION_TOKEN_INVALID', 'Invalid token'),
      });
      await render(<App />);

      expect(
        await screen.findByText('We couldn’t confirm it.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(/This link has expired or was already used/),
      ).toBeOnTheScreen();
    });
  });
});
