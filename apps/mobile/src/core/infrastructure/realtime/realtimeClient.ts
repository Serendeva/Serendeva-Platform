import {
  AppState,
  type AppStateStatus,
  type NativeEventSubscription,
} from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { env } from '../env/env';
import {
  isEventPayload,
  REALTIME_EVENTS,
  type RealtimeEventName,
  type RealtimeEvents,
} from './events';

/** How the connection gets and renews its token. Supplied by the auth feature (core never imports features). */
export interface RealtimeAuth {
  readonly getAccessToken: () => string | null;
  readonly refreshAccessToken: () => Promise<string | null>;
}

type Listener<E extends RealtimeEventName> = (
  payload: RealtimeEvents[E],
) => void;
type StatusListener = (connected: boolean) => void;

/** After the server refuses a connection outright, try again after this long. */
const REFUSED_RETRY_MS = 30_000;
const MAX_AUTH_ATTEMPTS = 3;

/** The API's own origin: Socket.io lives at the server root, not under /api/v1. */
function serverOrigin(): string {
  return env.apiUrl.replace(/\/api\/v\d+\/?$/, '');
}

/** "Invalid/expired → refuse connection with 4401" (CONTRACTS_AND_EVENTS.md §5). */
function isAuthRefusal(err: Error & { data?: unknown }): boolean {
  const data = err.data;
  if (typeof data === 'object' && data !== null && 'code' in data)
    return data.code === 4401;
  return err.message === 'Unauthorized';
}

/**
 * The app's single Socket.io connection (CONTRACTS_AND_EVENTS.md §5). Events are hints, not
 * a source of truth: anything that matters is also fetched over REST, so this can fail or
 * drop at any time without breaking a screen — polling simply carries on.
 */
export class RealtimeClient {
  private socket: Socket | null = null;
  private auth: RealtimeAuth | null = null;
  private appState: NativeEventSubscription | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Map<
    RealtimeEventName,
    Set<(payload: unknown) => void>
  >();
  private readonly statusListeners = new Set<StatusListener>();
  private connected = false;
  private isEvicted = false;
  private refreshingSocket: Socket | null = null;
  private authAttempts = 0;

  constructor(private readonly connectTo: typeof io = io) {}

  /** Opens the connection for a signed-in session. Calling it again while running is a no-op. */
  start(auth: RealtimeAuth): void {
    this.auth = auth;
    if (this.socket) return;

    this.isEvicted = false;
    this.authAttempts = 0;
    const socket = this.connectTo(serverOrigin(), {
      transports: ['websocket'],
      autoConnect: false,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 60_000,
      // A function, so every (re)connect presents the current token, not the first one.
      auth: callback => callback({ token: this.auth?.getAccessToken() ?? '' }),
    });

    socket.on('connect', () => {
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = null;
      this.authAttempts = 0;
      this.setStatus(true);
    });
    socket.on('disconnect', reason => {
      this.setStatus(false);
      // Socket.io does not reconnect after an explicit server disconnect (JWT expiry).
      if (reason === 'io server disconnect' && !this.isEvicted) {
        this.requestRenewal(socket);
      }
    });
    socket.on('connection:evicted', () => {
      // Reconnecting would evict another device and create a reconnect loop (§5.3).
      this.isEvicted = true;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = null;
      socket.disconnect();
      this.setStatus(false);
    });
    socket.on('connect_error', err => void this.onConnectError(err));
    for (const event of REALTIME_EVENTS) {
      socket.on(event, (payload: unknown) => this.dispatch(event, payload));
    }

    this.socket = socket;
    // Phones suspend sockets in the background; come back as soon as the app does.
    this.appState = AppState.addEventListener(
      'change',
      (state: AppStateStatus) => {
        if (
          state === 'active' &&
          !this.isEvicted &&
          !this.retryTimer &&
          this.socket &&
          !this.socket.connected &&
          this.refreshingSocket !== this.socket
        )
          this.socket.connect();
      },
    );
    socket.connect();
  }

  /** Closes the connection, e.g. on sign-out. Listeners stay registered for the next session. */
  stop(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.appState?.remove();
    this.appState = null;
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.auth = null;
    this.refreshingSocket = null;
    this.authAttempts = 0;
    this.isEvicted = false;
    this.setStatus(false);
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  /** Subscribes to one server event; returns the unsubscribe function. */
  on<E extends RealtimeEventName>(event: E, listener: Listener<E>): () => void {
    const set = this.listeners.get(event) ?? new Set();
    const wrapped = listener as (payload: unknown) => void;
    set.add(wrapped);
    this.listeners.set(event, set);
    return () => set.delete(wrapped);
  }

  /** Subscribes to connected/disconnected changes; returns the unsubscribe function. */
  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private dispatch(event: RealtimeEventName, payload: unknown): void {
    if (!isEventPayload(event, payload)) return;
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }

  private setStatus(connected: boolean): void {
    if (connected === this.connected) return;
    this.connected = connected;
    for (const listener of this.statusListeners) listener(connected);
  }

  private async onConnectError(err: Error & { data?: unknown }): Promise<void> {
    const socket = this.socket;
    // While `active`, Socket.io is already retrying on its own (e.g. server unreachable).
    if (!socket || socket.active) return;

    // Refused by the server: it will not retry by itself.
    if (isAuthRefusal(err) && this.auth) {
      this.requestRenewal(socket);
      return;
    }
    this.scheduleRetry(socket);
  }

  private requestRenewal(socket: Socket): void {
    if (this.isEvicted || this.retryTimer || this.refreshingSocket === socket)
      return;
    if (this.authAttempts === 0) void this.renewAndReconnect(socket);
    else if (this.authAttempts < MAX_AUTH_ATTEMPTS)
      this.scheduleRetry(socket, true, 1000 * 2 ** (this.authAttempts - 1));
    else this.scheduleRetry(socket, true, REFUSED_RETRY_MS, true);
  }

  private scheduleRetry(
    socket: Socket,
    shouldRenew = false,
    delay = REFUSED_RETRY_MS,
    resetAttempts = false,
  ): void {
    if (this.socket !== socket || this.isEvicted) return;
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.socket === socket && !this.isEvicted) {
        if (resetAttempts) this.authAttempts = 0;
        if (shouldRenew) void this.renewAndReconnect(socket);
        else socket.connect();
      }
    }, delay);
  }

  private async renewAndReconnect(socket: Socket): Promise<void> {
    if (
      this.socket !== socket ||
      this.isEvicted ||
      this.refreshingSocket === socket
    )
      return;
    const auth = this.auth;
    if (!auth) return;
    this.refreshingSocket = socket;
    this.authAttempts += 1;
    try {
      const token = await auth.refreshAccessToken();
      // A late refresh cannot resurrect a signed-out or replaced session.
      if (this.socket === socket && this.auth === auth && !this.isEvicted) {
        if (token) socket.connect();
        // The auth adapter also returns null for temporary network errors, keeping the old
        // access token and session. A rejected/ended session clears its token or stops us.
        else if (auth.getAccessToken() !== null)
          this.scheduleRetry(socket, true, REFUSED_RETRY_MS, true);
      }
    } catch {
      this.scheduleRetry(socket, true, REFUSED_RETRY_MS, true);
    } finally {
      if (this.refreshingSocket === socket) this.refreshingSocket = null;
    }
  }
}

export const realtime = new RealtimeClient();

/** While events arrive live, polling is only a safety net for a missed one. */
export const LIVE_SAFETY_POLL_MS = 30_000;

/**
 * Poll interval for something that is still being processed: `pollMs` when only polling
 * will notice it finish, much slower while the live connection will announce it anyway.
 */
export function pollInterval(pollMs: number): number {
  return realtime.isConnected()
    ? Math.max(pollMs, LIVE_SAFETY_POLL_MS)
    : pollMs;
}
