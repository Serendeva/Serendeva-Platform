import { WS_AUTH_REFUSED_CODE, WS_CONNECTION_EVENTS } from '@serendeva/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeAuthService, RealtimeUnauthorizedException } from '../realtime-auth.service';
import { MAX_SOCKETS_PER_USER, RealtimeGateway, userRoom } from '../realtime.gateway';

type Middleware = (socket: FakeSocket, next: (err?: Error) => void) => void;

interface FakeSocket {
  id: string;
  data: { userId?: string; expiresAtMs?: number };
  handshake: { auth: unknown; issued: number };
  join: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  once: (event: string, listener: () => void) => void;
  emitDisconnect: () => void;
}

function makeSocket(id: string, overrides: Partial<FakeSocket> = {}): FakeSocket {
  const listeners = new Map<string, () => void>();
  return {
    id,
    data: {},
    handshake: { auth: { token: 't' }, issued: Date.now() },
    join: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    once: (event, listener) => void listeners.set(event, listener),
    emitDisconnect: () => listeners.get('disconnect')?.(),
    ...overrides,
  };
}

function makeGateway(identity: { userId: string; expiresAtMs: number } | 'refuse') {
  const auth = {
    authenticate: vi.fn(() => {
      if (identity === 'refuse') throw new RealtimeUnauthorizedException();
      return identity;
    }),
    assertActive: vi.fn(async (_userId: string): Promise<void> => undefined),
  };
  const peers: FakeSocket[] = [];
  const disconnectSockets = vi.fn();
  const server = {
    use: vi.fn(),
    in: vi.fn(() => ({ fetchSockets: vi.fn(async () => peers), disconnectSockets })),
  };
  const gateway = new RealtimeGateway(auth as unknown as RealtimeAuthService);
  gateway.afterInit(server as never);
  const middleware = server.use.mock.calls[0]?.[0] as Middleware;
  return { gateway, auth, server, peers, middleware, disconnectSockets };
}

const NOW = new Date('2026-10-18T12:00:00.000Z');

describe('userRoom', () => {
  it('names the per-user room user:{id}', () => {
    expect(userRoom('u_1')).toBe('user:u_1');
  });
});

describe('RealtimeGateway handshake middleware', () => {
  it('is registered once, when the server starts', () => {
    const { server } = makeGateway({ userId: 'u_1', expiresAtMs: NOW.getTime() + 60_000 });
    expect(server.use).toHaveBeenCalledTimes(1);
  });

  it('accepts a valid token: records who it is and lets the connection through', async () => {
    const { middleware, auth } = makeGateway({
      userId: 'u_1',
      expiresAtMs: NOW.getTime() + 60_000,
    });
    const socket = makeSocket('s1');
    const next = vi.fn();
    await middleware(socket, next);
    expect(auth.authenticate).toHaveBeenCalledWith({ token: 't' });
    expect(socket.data).toMatchObject({ userId: 'u_1', expiresAtMs: NOW.getTime() + 60_000 });
    expect(next).toHaveBeenCalledWith();
  });

  it('refuses a bad token with the 4401 error and joins no room', async () => {
    const { middleware } = makeGateway('refuse');
    const socket = makeSocket('s1');
    const next = vi.fn();
    await middleware(socket, next);
    const err = next.mock.calls[0]?.[0] as Error & { data: { code: number } };
    expect(err.message).toBe('Unauthorized');
    expect(err.data.code).toBe(WS_AUTH_REFUSED_CODE);
    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.data.userId).toBeUndefined();
  });

  it('turns an unexpected failure into the same generic refusal (never leaks internals)', async () => {
    const { middleware, auth } = makeGateway('refuse');
    auth.authenticate.mockImplementationOnce(() => {
      throw new Error('secret config detail');
    });
    const next = vi.fn();
    await middleware(makeSocket('s1'), next);
    const err = next.mock.calls[0]?.[0] as Error & { data: { code: number } };
    expect(err.message).toBe('Unauthorized');
    expect(err.data.code).toBe(WS_AUTH_REFUSED_CODE);
  });
});

describe('RealtimeGateway deactivated accounts', () => {
  it('refuses a handshake whose account is pending deletion, even with a valid token', async () => {
    const { middleware, auth } = makeGateway({
      userId: 'u_1',
      expiresAtMs: NOW.getTime() + 60_000,
    });
    auth.assertActive.mockRejectedValueOnce(new RealtimeUnauthorizedException());
    const next = vi.fn();
    const socket = makeSocket('s1');
    await middleware(socket, next);
    const err = next.mock.calls[0]?.[0] as Error & { data: { code: number } };
    expect(err.data.code).toBe(WS_AUTH_REFUSED_CODE);
    expect(socket.data.userId).toBeUndefined();
  });

  it('drops every live socket of a user when their account is deactivated', () => {
    const { gateway, server, disconnectSockets } = makeGateway({
      userId: 'u_1',
      expiresAtMs: NOW.getTime() + 60_000,
    });
    gateway.onUserDeactivated({ userId: 'u_1' });
    expect(server.in).toHaveBeenCalledWith('user:u_1');
    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });
});

describe('RealtimeGateway connections', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const connected = (id: string, expiresInMs: number, userId = 'u_1'): FakeSocket =>
    makeSocket(id, { data: { userId, expiresAtMs: NOW.getTime() + expiresInMs } });

  it('joins the socket to exactly its own user room', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 60_000);
    peers.push(socket);
    await gateway.handleConnection(socket as never);
    expect(socket.join).toHaveBeenCalledTimes(1);
    expect(socket.join).toHaveBeenCalledWith('user:u_1');
  });

  it('re-checks the account after joining the room, so a deactivation that fired between the handshake check and the join cannot leave the socket open', async () => {
    const { gateway, auth, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 60_000);
    peers.push(socket);
    auth.assertActive.mockRejectedValueOnce(new RealtimeUnauthorizedException());
    await gateway.handleConnection(socket as never);

    expect(socket.join).toHaveBeenCalledWith('user:u_1');
    expect(auth.assertActive).toHaveBeenCalledWith('u_1');
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('keeps the socket when the account is still active after the join', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 60_000);
    peers.push(socket);
    await gateway.handleConnection(socket as never);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('disconnects the socket the moment its token expires, so it must re-authenticate', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 60_000);
    peers.push(socket);
    await gateway.handleConnection(socket as never);

    vi.advanceTimersByTime(59_999);
    expect(socket.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('disconnects immediately if the token expired between the handshake and the connection', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', -1);
    peers.push(socket);
    await gateway.handleConnection(socket as never);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('cancels the expiry timer when the client disconnects first (no leaked timers)', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 60_000);
    peers.push(socket);
    await gateway.handleConnection(socket as never);
    expect(vi.getTimerCount()).toBe(1);
    socket.emitDisconnect();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(120_000);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('never schedules a timer longer than setTimeout can hold', async () => {
    const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
    const socket = connected('s1', 90 * 24 * 3600 * 1000);
    peers.push(socket);
    const spy = vi.spyOn(globalThis, 'setTimeout');
    await gateway.handleConnection(socket as never);
    expect(spy.mock.calls[0]?.[1]).toBeLessThanOrEqual(2 ** 31 - 1);
    spy.mockRestore();
  });

  describe('per-user connection cap', () => {
    it('allows up to the cap without evicting anyone', async () => {
      const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
      for (let i = 0; i < MAX_SOCKETS_PER_USER; i++) peers.push(connected(`s${i}`, 60_000));
      await gateway.handleConnection(peers[peers.length - 1] as never);
      for (const p of peers) expect(p.disconnect).not.toHaveBeenCalledWith(true);
    });

    it('evicts the OLDEST socket when a new one exceeds the cap, keeping the newest', async () => {
      const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
      for (let i = 0; i <= MAX_SOCKETS_PER_USER; i++) {
        const socket = connected(`s${i}`, 60_000);
        socket.handshake.issued = NOW.getTime() + i; // s0 is the oldest
        peers.push(socket);
      }
      const newest = peers[peers.length - 1] as FakeSocket;
      await gateway.handleConnection(newest as never);
      expect(peers[0]?.disconnect).toHaveBeenCalledWith(true);
      expect(newest.disconnect).not.toHaveBeenCalled();
      expect(peers.filter((p) => p.disconnect.mock.calls.length > 0)).toHaveLength(1);
    });

    it('tells the evicted socket why BEFORE dropping it, so it does not reconnect into a loop', async () => {
      const { gateway, peers } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
      for (let i = 0; i <= MAX_SOCKETS_PER_USER; i++) {
        const socket = connected(`s${i}`, 60_000);
        socket.handshake.issued = NOW.getTime() + i;
        peers.push(socket);
      }
      await gateway.handleConnection(peers[peers.length - 1] as never);
      const [oldest, ...others] = peers as [FakeSocket, ...FakeSocket[]];
      expect(oldest.emit).toHaveBeenCalledWith(WS_CONNECTION_EVENTS.EVICTED);
      expect(oldest.emit.mock.invocationCallOrder[0]).toBeLessThan(
        oldest.disconnect.mock.invocationCallOrder[0] ?? 0,
      );
      for (const other of others) expect(other.emit).not.toHaveBeenCalled();
    });

    it("counts only that user: it asks for the sockets in the connecting user's room", async () => {
      const { gateway, peers, server } = makeGateway({ userId: 'u_1', expiresAtMs: 0 });
      const socket = connected('s1', 60_000, 'u_7');
      peers.push(socket);
      await gateway.handleConnection(socket as never);
      expect(server.in).toHaveBeenCalledWith('user:u_7');
    });
  });
});
