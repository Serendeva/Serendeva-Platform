import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/** Same origins the HTTP API allows (main.ts). Native mobile sends no Origin header and is unaffected. */
export function allowedSocketOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return [env.WEB_ORIGIN ?? 'http://localhost:3000', env.MOBILE_ORIGIN ?? 'http://localhost:8081'];
}

export function buildSocketServerOptions(origins: readonly string[]): Partial<ServerOptions> {
  return {
    // WebSocket only: the handshake token travels in `auth`, and there is no polling session to
    // authenticate separately.
    transports: ['websocket'],
    cors: { origin: [...origins], credentials: true },
    serveClient: false,
    // Clients have no inbound events (CONTRACTS_AND_EVENTS.md §5): refuse anything sizeable.
    maxHttpBufferSize: 1024,
  };
}

/** Applies the platform's Socket.io server options to every gateway. */
export class SocketIoAdapter extends IoAdapter {
  override createIOServer(port: number, options?: ServerOptions): unknown {
    return super.createIOServer(port, {
      ...options,
      ...buildSocketServerOptions(allowedSocketOrigins()),
    });
  }
}
