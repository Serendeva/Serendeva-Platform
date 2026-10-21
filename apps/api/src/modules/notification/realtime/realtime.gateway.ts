import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { OnGatewayConnection, OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import { WS_CONNECTION_EVENTS } from '@serendeva/types';
import type { Server, Socket } from 'socket.io';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../../common/events/user-deactivated.event';
import { RealtimeAuthService, RealtimeUnauthorizedException } from './realtime-auth.service';

/** Live sockets one user may hold; beyond it the oldest is told (`connection:evicted`) and dropped. */
export const MAX_SOCKETS_PER_USER = 5;

/** setTimeout stores its delay in a signed 32-bit int; anything larger fires immediately. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export const userRoom = (userId: string): string => `user:${userId}`;

interface AuthenticatedSocketData {
  userId?: string;
  expiresAtMs?: number;
}

/**
 * The Socket.io boundary (CONTRACTS_AND_EVENTS.md §5): authenticates the handshake, puts each
 * socket in its user's room, and drops it when its access token expires so the client must
 * present a fresh one. Clients have no inbound events: nothing here subscribes to messages.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  private server: Server | null = null;

  constructor(private readonly auth: RealtimeAuthService) {}

  afterInit(server: Server): void {
    this.server = server;
    server.use((socket, next) => this.authenticate(socket, next));
  }

  async handleConnection(socket: Socket): Promise<void> {
    const { userId, expiresAtMs } = socket.data as AuthenticatedSocketData;
    if (userId === undefined || expiresAtMs === undefined) {
      // Unreachable through the middleware; fail closed rather than leave an anonymous socket open.
      socket.disconnect(true);
      return;
    }
    await socket.join(userRoom(userId));
    // The handshake already checked, but a deactivation event that fired before the join above reached
    // no one; checking again now that the socket is in the room closes that gap. Fail closed.
    try {
      await this.auth.assertActive(userId);
    } catch {
      socket.disconnect(true);
      return;
    }
    this.disconnectAtExpiry(socket, expiresAtMs);
    await this.evictBeyondCap(userId);
  }

  /** Delivers an event to every live socket of one user. Fire-and-forget: nobody may be listening. */
  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(userRoom(userId)).emit(event, payload);
  }

  /** An account pending deletion keeps no live connection (its token would otherwise last 15 minutes). */
  @OnEvent(USER_DEACTIVATED_EVENT)
  onUserDeactivated({ userId }: UserDeactivatedEvent): void {
    this.server?.in(userRoom(userId)).disconnectSockets(true);
  }

  private async authenticate(socket: Socket, next: (err?: Error) => void): Promise<void> {
    try {
      const identity = this.auth.authenticate(socket.handshake.auth);
      await this.auth.assertActive(identity.userId);
      Object.assign(socket.data as AuthenticatedSocketData, identity);
      next();
    } catch (err) {
      if (!(err instanceof RealtimeUnauthorizedException)) {
        this.logger.error(`Unexpected failure authenticating a socket: ${String(err)}`);
      }
      next(new RealtimeUnauthorizedException());
    }
  }

  private disconnectAtExpiry(socket: Socket, expiresAtMs: number): void {
    const remaining = expiresAtMs - Date.now();
    if (remaining <= 0) {
      socket.disconnect(true);
      return;
    }
    const timer = setTimeout(() => socket.disconnect(true), Math.min(remaining, MAX_TIMER_MS));
    timer.unref();
    socket.once('disconnect', () => clearTimeout(timer));
  }

  private async evictBeyondCap(userId: string): Promise<void> {
    if (!this.server) return;
    const sockets = await this.server.in(userRoom(userId)).fetchSockets();
    const excess = sockets.length - MAX_SOCKETS_PER_USER;
    if (excess <= 0) return;
    [...sockets]
      .sort((a, b) => a.handshake.issued - b.handshake.issued)
      .slice(0, excess)
      .forEach((oldest) => {
        // Say why first: eviction and token expiry both end in "io server disconnect", but only
        // expiry should be answered by reconnecting (otherwise N tabs evict each other forever).
        oldest.emit(WS_CONNECTION_EVENTS.EVICTED);
        oldest.disconnect(true);
      });
  }
}
