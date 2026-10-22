import { Injectable, Logger } from '@nestjs/common';
import { WS_PAYLOAD_SCHEMAS, type WsEvent, type WsEventPayloads } from '@serendeva/types';
import { RealtimeGateway } from './realtime.gateway';

/**
 * The one way the rest of the app pushes to a user's live sockets. Typed per event, validated
 * against the shared payload schema, and strictly best effort: realtime is a hint (clients
 * reconcile over REST), so a failure here is logged and never propagates to the caller.
 */
@Injectable()
export class RealtimeEmitterService {
  private readonly logger = new Logger(RealtimeEmitterService.name);

  constructor(private readonly gateway: RealtimeGateway) {}

  emitToUser<E extends WsEvent>(userId: string, event: E, payload: WsEventPayloads[E]): void {
    // An empty id would address the room "user:", i.e. nobody -- or, worse, a shared one.
    if (userId === '') return;
    if (!WS_PAYLOAD_SCHEMAS[event].safeParse(payload).success) {
      this.logger.error(`Dropping "${event}": payload does not match its contract`);
      return;
    }
    try {
      this.gateway.emitToUser(userId, event, payload);
    } catch (err) {
      this.logger.error(`Could not emit "${event}": ${String(err)}`);
    }
  }
}
