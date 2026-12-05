import { Alert, AppState, Linking } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import { fail } from '../../helpers/http';

const GOOGLE = '/calendar/sync/google';

async function openCalendar(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
  await screen.findByText('Google Calendar');
}

/** The handler the card registered for the app coming back to the foreground. */
function captureAppStateHandler(): () => void {
  let handler: ((state: string) => void) | null = null;
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type, listener) => {
      handler = listener as (state: string) => void;
      return { remove: jest.fn() };
    });
  return () => {
    if (!handler)
      throw new Error('The card is not listening for the app returning');
    handler('active');
  };
}

afterEach(() => {
  jest.restoreAllMocks();
});

// Linking Google Calendar from the Calendar tab, in the real App (signed in), over HTTP to a fake backend.
describe('google calendar', () => {
  it('offers to connect when it is not linked', async () => {
    await renderSignedInApp();
    await openCalendar();

    expect(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('sends the person to Google to allow it, then syncs when they are back', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const comeBack = captureAppStateHandler();
    const backend = await renderSignedInApp();
    await openCalendar();

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    );

    expect(open).toHaveBeenCalledWith('https://accounts.google.test/consent');
    // They say yes on Google's page, and return to the app.
    backend.state.google.allowed = true;
    await act(async () => comeBack());

    expect(
      await screen.findByText('Synced: 2 new, 1 updated, 0 removed.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Connected')).toBeOnTheScreen();
    expect(screen.getByText(/Last synced/)).toBeOnTheScreen();
    expect(backend.requests('POST', GOOGLE)).toHaveLength(2);
  });

  it('says so when they come back without allowing it', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const comeBack = captureAppStateHandler();
    await renderSignedInApp();
    await openCalendar();
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    );

    await act(async () => comeBack());

    expect(
      await screen.findByText(/Google Calendar isn’t connected yet/),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('syncs again on request when it is linked', async () => {
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.google = {
          connected: true,
          allowed: true,
          lastSyncedAt: '2026-10-21T08:00:00.000Z',
        };
      },
    });
    await openCalendar();
    expect(await screen.findByText('Connected')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));

    expect(
      await screen.findByText('Synced: 2 new, 1 updated, 0 removed.'),
    ).toBeOnTheScreen();
    expect(backend.requests('POST', GOOGLE)).toHaveLength(1);
  });

  it('unlinks after a confirmation, and not before', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.google = {
          connected: true,
          allowed: true,
          lastSyncedAt: '2026-10-21T08:00:00.000Z',
        };
      },
    });
    await openCalendar();
    await screen.findByText('Connected');

    await fireEvent.press(screen.getByRole('button', { name: 'Disconnect' }));

    expect(backend.requests('DELETE', GOOGLE)).toHaveLength(0);
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    const confirm = buttons.find(button => button.text === 'Disconnect');
    await act(async () => confirm?.onPress?.());

    expect(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    ).toBeOnTheScreen();
    expect(backend.requests('DELETE', GOOGLE)).toHaveLength(1);
  });

  it('explains when Google sync is not available on the server', async () => {
    await renderSignedInApp({
      prepare: b => b.fail(`POST ${GOOGLE}`, fail(503, 'SERVICE_UNAVAILABLE')),
    });
    await openCalendar();

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    );

    expect(
      await screen.findByText('Google Calendar isn’t available right now.'),
    ).toBeOnTheScreen();
  });

  it('shows the card on a calendar with no events too', async () => {
    await renderSignedInApp({
      prepare: b => {
        b.state.events = [];
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));

    expect(await screen.findByText('Nothing coming up')).toBeOnTheScreen();
    expect(
      await screen.findByRole('button', { name: 'Connect Google Calendar' }),
    ).toBeOnTheScreen();
  });
});
