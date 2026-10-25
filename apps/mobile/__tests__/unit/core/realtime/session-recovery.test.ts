import { AppState } from 'react-native';
import { RealtimeClient } from '../../../../src/core/infrastructure/realtime/realtimeClient';
import { lastSocket, handshakeToken } from '../../../helpers/socket';

const clients: RealtimeClient[] = [];
function start(refresh = jest.fn(async (): Promise<string | null> => 'fresh')) {
  const client = new RealtimeClient();
  let token = 'old';
  client.start({
    getAccessToken: () => token,
    refreshAccessToken: async () => {
      const next = await refresh();
      if (next) token = next;
      return next;
    },
  });
  clients.push(client);
  return { client, refresh, socket: lastSocket() };
}
afterEach(() => {
  for (const client of clients.splice(0)) client.stop();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('live session recovery', () => {
  it('does not refresh for unrelated token or jwt messages', async () => {
    jest.useFakeTimers();
    const { socket, refresh } = start();
    socket.active = false;
    socket.fire('connect_error', new Error('token service unavailable'));
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(30000);
    expect(socket.connectCalls).toBe(2);
  });

  it('backs off repeated refusals and caps a burst at three refreshes', async () => {
    jest.useFakeTimers();
    const { socket, refresh } = start();
    socket.active = false;
    const refuse = () => {
      socket.active = false;
      socket.fire('connect_error', new Error('Unauthorized'));
    };
    refuse();
    await settle();
    refuse();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1000);
    expect(refresh).toHaveBeenCalledTimes(2);
    refuse();
    await jest.advanceTimersByTimeAsync(2000);
    expect(refresh).toHaveBeenCalledTimes(3);
    refuse();
    await jest.advanceTimersByTimeAsync(29999);
    expect(refresh).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(4);
  });
  it('renews and reconnects after the server ends the expired access token', async () => {
    const { socket, refresh } = start();
    socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(socket.connectCalls).toBe(2);
    expect(handshakeToken(socket)).toBe('fresh');
  });
  it('coalesces disconnect and auth errors into one refresh', async () => {
    let finish: ((token: string) => void) | undefined;
    const refresh = jest.fn(
      () =>
        new Promise<string>(resolve => {
          finish = resolve;
        }),
    );
    const { socket } = start(refresh);
    socket.active = false;
    socket.fire('disconnect', 'io server disconnect');
    expect(refresh).toHaveBeenCalledTimes(1);
    socket.fire('connect_error', new Error('Unauthorized'));
    expect(refresh).toHaveBeenCalledTimes(1);
    if (!finish) throw new Error('Refresh did not start');
    finish('fresh');
    await settle();
    expect(socket.connectCalls).toBe(2);
  });
  it('does not reconnect an evicted device, including when it returns to the foreground', async () => {
    const changes: ((state: string) => void)[] = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_name, listener) => {
        changes.push(listener as (state: string) => void);
        return { remove: jest.fn() };
      });
    const { socket, refresh } = start();
    socket.fire('connection:evicted');
    socket.fire('disconnect', 'io server disconnect');
    changes.forEach(change => change('active'));
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    expect(socket.connectCalls).toBe(1);
  });
  it('does not resurrect the socket after sign-out during renewal', async () => {
    let finish: ((token: string) => void) | undefined;
    const { client, socket, refresh } = start(
      jest.fn(
        () =>
          new Promise<string>(resolve => {
            finish = resolve;
          }),
      ),
    );
    socket.fire('disconnect', 'io server disconnect');
    expect(refresh).toHaveBeenCalledTimes(1);
    client.stop();
    if (!finish) throw new Error('Refresh did not start');
    finish('late');
    await settle();
    expect(socket.connectCalls).toBe(1);
  });
  it('does not reconnect immediately when renewal is unavailable', async () => {
    const { socket, refresh } = start(jest.fn(async () => null));
    socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(socket.connectCalls).toBe(1);
  });
  it('backs off if renewing throws, and cancels the retry on sign-out', async () => {
    jest.useFakeTimers();
    const { client, socket, refresh } = start(
      jest.fn(async (): Promise<string | null> => {
        throw new Error('Offline');
      }),
    );
    socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(socket.connectCalls).toBe(1);
    client.stop();
    await jest.advanceTimersByTimeAsync(30000);
    expect(socket.connectCalls).toBe(1);
  });
  it('retries renewal after a temporary offline answer instead of stopping live updates', async () => {
    jest.useFakeTimers();
    const refresh = jest
      .fn(async (): Promise<string | null> => 'fresh')
      .mockResolvedValueOnce(null);
    const { socket } = start(refresh);
    socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(socket.connectCalls).toBe(1);
    await jest.advanceTimersByTimeAsync(30000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(socket.connectCalls).toBe(2);
    expect(handshakeToken(socket)).toBe('fresh');
  });
});
