import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  AccessibilityInfo,
  AppState,
  type AppStateStatus,
  Alert,
  type AlertButton,
} from 'react-native';
import { BANNER_VISIBLE_MS } from '../../../src/features/notifications';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR } from '../../helpers/backend';
import {
  acceptConnection,
  dropConnection,
  handshakeToken,
  lastSocket,
  serverEmits,
  sockets,
} from '../../helpers/socket';

const garmentDone = {
  jobId: 'job_1',
  type: 'garment:process',
  entityId: 'gar_oxford',
  result: { category: 'TOP' },
};

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

// Live events in the real App, with a test playing the Socket.io server (see jest.setup.ts).
describe('live updates and notifications', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('the connection', () => {
    it('opens once signed in, presenting the session’s access token', async () => {
      await renderSignedInApp();

      expect(sockets()).toHaveLength(1);
      expect(lastSocket().url).toBe('http://localhost:3001');
      expect(handshakeToken(lastSocket())).toBe('access-2');
    });

    it('closes on sign-out', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      await renderSignedInApp();
      const socket = lastSocket();
      await acceptConnection(socket);

      await fireEvent.press(screen.getByText('Profile'));
      await press('Sign out');
      const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
      await act(async () =>
        buttons.find(b => b.style === 'destructive')?.onPress?.(),
      );

      await screen.findByText('Welcome back.');
      expect(socket.connected).toBe(false);
      expect(socket.active).toBe(false);
    });

    it('re-reads the wardrobe after reconnecting, in case an event was missed meanwhile', async () => {
      const backend = await renderSignedInApp();
      await screen.findByText('14 pieces');
      await acceptConnection();
      await waitFor(() =>
        expect(
          backend.requests('GET', '/wardrobe/garments').length,
        ).toBeGreaterThan(0),
      );
      const before = backend.requests('GET', '/wardrobe/garments').length;

      await dropConnection();
      await acceptConnection();

      await waitFor(() =>
        expect(
          backend.requests('GET', '/wardrobe/garments').length,
        ).toBeGreaterThan(before),
      );
    });
  });

  describe('job events', () => {
    it('refreshes the wardrobe and announces a finished photo; tapping opens the item', async () => {
      const backend = await renderSignedInApp();
      await screen.findByText('14 pieces');
      await acceptConnection();
      const before = backend.requests('GET', '/wardrobe/garments').length;

      await serverEmits('job:completed', garmentDone);

      expect(await screen.findByText('Your item is ready')).toBeOnTheScreen();
      await waitFor(() =>
        expect(
          backend.requests('GET', '/wardrobe/garments').length,
        ).toBeGreaterThan(before),
      );

      await press(
        'Your item is ready. We’ve finished analysing your photo. Tap to see it.',
      );

      expect(
        await screen.findByRole('header', { name: 'Blue Oxford Shirt' }),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Your item is ready')).toBeNull();
    });

    it('announces a failed avatar as an error; tapping opens the avatar screen', async () => {
      await renderSignedInApp({
        avatar: { ...READY_AVATAR, status: 'FAILED', meshUrl: null },
      });
      await acceptConnection();

      await serverEmits('job:failed', {
        jobId: 'job_2',
        type: 'avatar:generate',
        entityId: 'av_1',
        error: { code: 'MESH_GENERATION_FAILED', message: 'worker error' },
      });

      expect(
        await screen.findByText('We couldn’t make your avatar'),
      ).toBeOnTheScreen();
      await press(
        'We couldn’t make your avatar. Tap to try again with new photos.',
      );
      expect(await screen.findByText('Take new photos')).toBeOnTheScreen();
    });

    it('shows a re-delivered event once', async () => {
      await renderSignedInApp();
      await acceptConnection();

      await serverEmits('job:completed', garmentDone);
      await serverEmits('job:completed', garmentDone);

      expect(await screen.findAllByText('Your item is ready')).toHaveLength(1);
      await press('Dismiss notification');
      expect(screen.queryByText('Your item is ready')).toBeNull();
    });

    it('ignores a malformed event rather than breaking the screen', async () => {
      await renderSignedInApp();
      await acceptConnection();

      await serverEmits('job:completed', { jobId: 'job_9' });

      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });
  });

  describe('server notifications', () => {
    it('shows one, and can be dismissed', async () => {
      await renderSignedInApp();
      await acceptConnection();

      await serverEmits('notification', {
        id: 'ntf_1',
        title: 'New season',
        body: 'Autumn styles are in.',
      });

      expect(
        await screen.findByText('Autumn styles are in.'),
      ).toBeOnTheScreen();
      await press('Dismiss notification');
      expect(screen.queryByText('Autumn styles are in.')).toBeNull();
    });

    it('opens nothing when its action is one the app does not know', async () => {
      await renderSignedInApp();
      await acceptConnection();
      await serverEmits('notification', {
        id: 'ntf_2',
        title: 'Outfit ideas',
        body: 'Three new looks.',
        action: { type: 'size', targetId: 'chart_1' },
      });

      await fireEvent.press(await screen.findByText('Three new looks.'));

      expect(screen.queryByText('Three new looks.')).toBeNull();
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });

    it('disappears on its own after a few seconds', async () => {
      await renderSignedInApp();
      await acceptConnection();
      jest.useFakeTimers();

      await serverEmits('notification', {
        id: 'ntf_3',
        title: 'Hello',
        body: 'Short-lived.',
      });
      expect(screen.getByText('Short-lived.')).toBeOnTheScreen();

      await act(async () => {
        jest.advanceTimersByTime(BANNER_VISIBLE_MS);
      });
      expect(screen.queryByText('Short-lived.')).toBeNull();
    });
  });
  describe('week 9–10 notification guarantees', () => {
    it('refreshes the avatar for a valid event without an entity id and never opens an invalid target', async () => {
      const backend = await renderSignedInApp({ avatar: READY_AVATAR });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await screen.findByText('Ada Lovelace');
      await waitFor(() =>
        expect(backend.requests('GET', '/avatar').length).toBeGreaterThan(0),
      );
      const reads = backend.requests('GET', '/avatar').length;
      await serverEmits('job:completed', {
        jobId: 'null_entity',
        type: 'avatar:generate',
        entityId: null,
        result: {},
      });
      await screen.findByText('Your avatar is ready');
      await waitFor(() =>
        expect(backend.requests('GET', '/avatar').length).toBeGreaterThan(
          reads,
        ),
      );
      expect(
        screen.queryByRole('button', {
          name: 'Your avatar is ready. Tap to see it in 3D.',
        }),
      ).toBeNull();
    });
    it('rejects malformed failed-job details and malformed suggestion ids', async () => {
      await renderSignedInApp();
      await serverEmits('job:failed', {
        jobId: 'bad',
        type: 'avatar:generate',
        entityId: null,
        error: {},
      });
      await serverEmits('outfit:suggested', {
        outfitIds: [42],
        requestType: 'DAILY',
      });
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });
    it('shows a missed try-on result as soon as the connection returns', async () => {
      const backend = await renderSignedInApp({ avatar: READY_AVATAR });
      await acceptConnection();
      await fireEvent.press(await screen.findByRole('tab', { name: 'Avatar' }));
      await screen.findByText('Smart casual');
      await press('Try on');
      await screen.findByText('Putting it on your avatar');
      await dropConnection();
      backend.state.tryOn.isRendered = true;
      backend.state.tryOn.job = { status: 'COMPLETED', error: null };
      await acceptConnection();
      await screen.findByLabelText('Your avatar wearing Smart casual');
      expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(2);
    });
    it('renews the session after token expiry without needing an app restart', async () => {
      const backend = await renderSignedInApp();
      const socket = lastSocket();
      await acceptConnection(socket);
      const previous = handshakeToken(socket);
      await act(async () => {
        socket.connected = false;
        socket.active = false;
        socket.fire('disconnect', 'io server disconnect');
      });
      await waitFor(() => expect(socket.connectCalls).toBeGreaterThan(1));
      expect(handshakeToken(socket)).not.toBe(previous);
      expect(backend.requests('POST', '/auth/refresh').length).toBeGreaterThan(
        1,
      );
    });
    it('does not replay a dismissed terminal job notification', async () => {
      await renderSignedInApp();
      await serverEmits('job:completed', garmentDone);
      await screen.findByText('Your item is ready');
      await press('Dismiss notification');
      await serverEmits('job:completed', garmentDone);
      expect(screen.queryByText('Your item is ready')).toBeNull();
    });
    it('keeps the banner until dismissed for screen-reader users', async () => {
      jest
        .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
        .mockResolvedValue(true);
      await renderSignedInApp();
      jest.useFakeTimers();
      await serverEmits('notification', {
        id: 'reader',
        title: 'Update',
        body: 'Read at your own pace.',
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BANNER_VISIBLE_MS * 2);
      });
      expect(screen.getByText('Read at your own pace.')).toBeOnTheScreen();
      await press('Dismiss notification');
      expect(screen.queryByText('Read at your own pace.')).toBeNull();
    });
    it('does not spend the reading time while the app is in the background', async () => {
      jest
        .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
        .mockResolvedValue(false);
      const changes: ((state: AppStateStatus) => void)[] = [];
      jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((name, listener) => {
          if (name === 'change')
            changes.push(listener as (state: AppStateStatus) => void);
          return { remove: jest.fn() };
        });
      await renderSignedInApp();
      jest.useFakeTimers();
      await serverEmits('notification', {
        id: 'background',
        title: 'Update',
        body: 'Still here on return.',
      });
      await act(async () => {
        changes.forEach(change => change('background'));
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BANNER_VISIBLE_MS * 2);
      });
      expect(screen.getByText('Still here on return.')).toBeOnTheScreen();
      await act(async () => {
        changes.forEach(change => change('active'));
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BANNER_VISIBLE_MS);
      });
      expect(screen.queryByText('Still here on return.')).toBeNull();
    });
  });
});
