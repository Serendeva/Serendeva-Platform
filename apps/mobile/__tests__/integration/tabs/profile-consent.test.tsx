import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.1.0' } },
}));

const CONSENT_PUT = 'PUT /users/me/consents/body-data';

async function openProfile(
  options: { consent?: boolean } = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({
    prepare: b => {
      b.state.bodyDataConsent = options.consent ?? true;
    },
  });
  await fireEvent.press(screen.getByRole('tab', { name: 'Profile' }));
  await screen.findByText('Ada Lovelace');
  return backend;
}

/** The "Body data & consent" row, found by its label, which carries its state. */
function row(state: string) {
  return screen.findByRole('button', {
    name: `Body data & consent, ${state}`,
  });
}

function lastAlertButtons(alert: jest.SpyInstance): AlertButton[] {
  return alert.mock.calls.at(-1)?.[2] as AlertButton[];
}

// The Profile row that shows and withdraws body-data consent, in the real App.
describe('Profile: body data & consent', () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows whether body data is allowed', async () => {
    await openProfile({ consent: true });
    expect(await row('Allowed')).toBeOnTheScreen();
  });

  it('shows "Not allowed" when consent was never given', async () => {
    await openProfile({ consent: false });
    expect(await row('Not allowed')).toBeOnTheScreen();
  });

  it('asks before withdrawing, naming what is kept, and sends nothing on Cancel', async () => {
    const backend = await openProfile();
    await fireEvent.press(await row('Allowed'));

    expect(alert).toHaveBeenCalledTimes(1);
    const [title, message] = alert.mock.calls[0] as [string, string];
    expect(title).toBe('Withdraw consent?');
    expect(message).toMatch(/measurements are kept/);
    expect(message).toMatch(/allow it again/);
    expect(message).toMatch(/avatar stays/);
    const buttons = lastAlertButtons(alert);
    expect(buttons.map(b => b.text)).toEqual(['Cancel', 'Withdraw']);

    await act(async () => buttons[0]?.onPress?.());

    expect(backend.requests('PUT')).toEqual([]);
    expect(await row('Allowed')).toBeOnTheScreen();
  });

  it('sends { granted: false } on Withdraw and shows the new state', async () => {
    const backend = await openProfile();
    await fireEvent.press(await row('Allowed'));

    await act(async () => lastAlertButtons(alert)[1]?.onPress?.());

    expect(await row('Not allowed')).toBeOnTheScreen();
    expect(
      backend.requests('PUT', '/users/me/consents/body-data')[0]?.body,
    ).toEqual({
      granted: false,
    });
    expect(backend.state.bodyDataConsent).toBe(false);
  });

  it('sends one request when Withdraw is triggered twice at once', async () => {
    const backend = await openProfile();
    await fireEvent.press(await row('Allowed'));
    const release = backend.hold(CONSENT_PUT);
    const withdraw = lastAlertButtons(alert)[1];

    await act(async () => {
      withdraw?.onPress?.();
      withdraw?.onPress?.();
    });
    release();

    expect(await row('Not allowed')).toBeOnTheScreen();
    expect(backend.requests('PUT')).toHaveLength(1);
  });

  it('keeps the state and says why when withdrawing fails', async () => {
    const backend = await openProfile();
    await fireEvent.press(await row('Allowed'));
    backend.fail(CONSENT_PUT, 'network');

    await act(async () => lastAlertButtons(alert)[1]?.onPress?.());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't reach Séréndeva. Check your connection and try again.",
    );
    expect(await row('Allowed')).toBeOnTheScreen();
    expect(backend.state.bodyDataConsent).toBe(true);
  });

  it('opens the consent screen when not allowed, and comes back to Profile after Allow', async () => {
    const backend = await openProfile({ consent: false });

    await fireEvent.press(await row('Not allowed'));
    expect(
      await screen.findByRole('header', {
        name: 'Before we build your avatar',
      }),
    ).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Allow and continue' }),
    );

    expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
    expect(await row('Allowed')).toBeOnTheScreen();
    // Profile asked for consent, not for photos: no camera.
    expect(screen.queryByRole('button', { name: 'Create avatar' })).toBeNull();
    expect(backend.requests('PUT')[0]?.body).toEqual({ granted: true });
  });

  it('after withdrawing, the avatar scan asks again before the camera', async () => {
    await openProfile();
    await fireEvent.press(await row('Allowed'));
    await act(async () => lastAlertButtons(alert)[1]?.onPress?.());
    await row('Not allowed');

    await fireEvent.press(await screen.findByLabelText('Avatar: None'));
    const start = await screen.findByRole('button', { name: 'Start' });
    await waitFor(() => expect(start).toBeEnabled());
    await fireEvent.press(start);

    expect(
      await screen.findByRole('header', {
        name: 'Before we build your avatar',
      }),
    ).toBeOnTheScreen();
  });
});
