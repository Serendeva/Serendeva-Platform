import { AppState } from 'react-native';
import {
  LIVE_SAFETY_POLL_MS,
  pollInterval,
  RealtimeClient,
} from '../../../../src/core/infrastructure/realtime/realtimeClient';
import { handshakeToken, lastSocket, sockets } from '../../../helpers/socket';

function makeClient(
  token: { current: string | null } = { current: 'access-1' },
) {
  const refresh = jest.fn(async () => {
    token.current = 'access-2';
    return token.current;
  });
  const client = new RealtimeClient();
  client.start({
    getAccessToken: () => token.current,
    refreshAccessToken: refresh,
  });
  return { client, refresh, token };
}

describe('RealtimeClient', () => {
  it('connects to the API origin over WebSocket, presenting the current access token', () => {
    const { token } = makeClient();
    const socket = lastSocket();

    expect(socket.url).toBe('http://localhost:3001');
    expect(socket.options.transports).toEqual(['websocket']);
    expect(socket.connectCalls).toBe(1);
    expect(handshakeToken(socket)).toBe('access-1');

    // A reconnect after a refresh presents the new token, not the first one.
    token.current = 'access-9';
    expect(handshakeToken(socket)).toBe('access-9');
  });

  it('opens one connection however often it is started', () => {
    const { client } = makeClient();
    client.start({
      getAccessToken: () => 'x',
      refreshAccessToken: async () => null,
    });
    expect(sockets()).toHaveLength(1);
  });

  it('reports connection changes', () => {
    const { client } = makeClient();
    const status = jest.fn();
    client.onStatus(status);
    const socket = lastSocket();

    socket.connected = true;
    socket.fire('connect');
    expect(client.isConnected()).toBe(true);
    socket.connected = false;
    socket.fire('disconnect', 'transport close');

    expect(status.mock.calls).toEqual([[true], [false]]);
    expect(client.isConnected()).toBe(false);
  });

  it('delivers well-formed events and drops malformed ones', () => {
    const { client } = makeClient();
    const listener = jest.fn();
    client.on('job:completed', listener);
    const socket = lastSocket();

    const event = {
      jobId: 'job_1',
      type: 'garment:process',
      entityId: 'gar_1',
      result: {},
    };
    socket.fire('job:completed', event);
    socket.fire('job:completed', { jobId: 'job_2' });
    socket.fire('job:completed', 'not an object');

    expect(listener.mock.calls).toEqual([[event]]);
  });

  it('checks the optional action of a notification', () => {
    const { client } = makeClient();
    const listener = jest.fn();
    client.on('notification', listener);
    const socket = lastSocket();

    socket.fire('notification', { id: 'n1', title: 'Hi', body: 'There' });
    socket.fire('notification', {
      id: 'n2',
      title: 'Hi',
      body: 'There',
      action: { type: 'garment' },
    });

    expect(listener.mock.calls.map(([n]) => (n as { id: string }).id)).toEqual([
      'n1',
    ]);
  });

  it('stops delivering to an unsubscribed listener', () => {
    const { client } = makeClient();
    const listener = jest.fn();
    const unsubscribe = client.on('notification', listener);
    unsubscribe();

    lastSocket().fire('notification', { id: 'n1', title: 'Hi', body: 'There' });

    expect(listener).not.toHaveBeenCalled();
  });

  describe('when the connection fails', () => {
    it('leaves retrying to Socket.io while it is still trying (e.g. server unreachable)', () => {
      const { refresh } = makeClient();
      const socket = lastSocket();
      socket.active = true;

      socket.fire('connect_error', new Error('websocket error'));

      expect(refresh).not.toHaveBeenCalled();
      expect(socket.connectCalls).toBe(1);
    });

    it.each([
      [
        'a 4401 code',
        Object.assign(new Error('refused'), { data: { code: 4401 } }),
      ],
      ['an "Unauthorized" message', new Error('Unauthorized')],
    ])(
      'renews the session and reconnects when refused with %s',
      async (_label, error) => {
        const { refresh } = makeClient();
        const socket = lastSocket();
        socket.active = false;

        socket.fire('connect_error', error);
        await Promise.resolve();
        await Promise.resolve();

        expect(refresh).toHaveBeenCalledTimes(1);
        expect(socket.connectCalls).toBe(2);
        expect(handshakeToken(socket)).toBe('access-2');
      },
    );

    it('does not reconnect when the session cannot be renewed', async () => {
      const client = new RealtimeClient();
      client.start({
        getAccessToken: () => 'old',
        refreshAccessToken: async () => null,
      });
      const socket = lastSocket();
      socket.active = false;

      socket.fire('connect_error', new Error('Unauthorized'));
      await Promise.resolve();
      await Promise.resolve();

      expect(socket.connectCalls).toBe(1);
    });

    it('tries again later when refused for another reason', () => {
      jest.useFakeTimers();
      try {
        const { refresh } = makeClient();
        const socket = lastSocket();
        socket.active = false;

        socket.fire('connect_error', new Error('server error'));
        expect(socket.connectCalls).toBe(1);
        jest.advanceTimersByTime(30_000);

        expect(socket.connectCalls).toBe(2);
        expect(refresh).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('reconnects when the app returns to the foreground', () => {
    const listeners: ((state: string) => void)[] = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        listeners.push(listener as (state: string) => void);
        return { remove: jest.fn() };
      });
    makeClient();
    const socket = lastSocket();

    listeners.forEach(listener => listener('active'));

    expect(socket.connectCalls).toBe(2);
  });

  it('stops: disconnects, reports offline, and delivers nothing more', () => {
    const { client } = makeClient();
    const listener = jest.fn();
    const status = jest.fn();
    client.on('notification', listener);
    client.onStatus(status);
    const socket = lastSocket();
    socket.connected = true;
    socket.fire('connect');

    client.stop();
    socket.fire('notification', { id: 'n1', title: 'Hi', body: 'There' });

    expect(socket.connected).toBe(false);
    expect(status).toHaveBeenLastCalledWith(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('pollInterval', () => {
  it('polls at the given rate without a live connection, and only as a safety net with one', () => {
    // The shared `realtime` client is not started here, so it is disconnected.
    expect(pollInterval(5_000)).toBe(5_000);
    expect(LIVE_SAFETY_POLL_MS).toBeGreaterThan(5_000);
  });
});
