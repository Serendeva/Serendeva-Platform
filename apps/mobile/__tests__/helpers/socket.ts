import { act } from '@testing-library/react-native';

/** The fake socket from jest.setup.ts, as a test (playing the server) sees it. */
export interface FakeSocket {
  readonly url: string;
  readonly options: {
    readonly auth?: (callback: (data: unknown) => void) => void;
    readonly transports?: string[];
    readonly autoConnect?: boolean;
  };
  connected: boolean;
  active: boolean;
  readonly connectCalls: number;
  fire(event: string, ...args: unknown[]): void;
}

export function sockets(): FakeSocket[] {
  return (global as unknown as { mockSockets: FakeSocket[] }).mockSockets;
}

export function lastSocket(): FakeSocket {
  const socket = sockets().at(-1);
  if (!socket) throw new Error('No socket was opened');
  return socket;
}

/** The token the client would present in the handshake right now. */
export function handshakeToken(socket: FakeSocket): unknown {
  let data: unknown;
  socket.options.auth?.(value => (data = value));
  return (data as { token?: unknown } | undefined)?.token;
}

/** The server accepts the connection. */
export async function acceptConnection(socket = lastSocket()): Promise<void> {
  await act(async () => {
    socket.connected = true;
    socket.fire('connect');
  });
}

/** The server drops the connection (network loss, server restart, ...). */
export async function dropConnection(socket = lastSocket()): Promise<void> {
  await act(async () => {
    socket.connected = false;
    socket.fire('disconnect', 'transport close');
  });
}

/** The server pushes an event to this client. */
export async function serverEmits(
  event: string,
  payload: unknown,
  socket = lastSocket(),
): Promise<void> {
  await act(async () => socket.fire(event, payload));
}
