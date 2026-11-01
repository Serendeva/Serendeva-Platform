import { Logger } from '@nestjs/common';
import type { PushEnvelope, PushTicket, PushTransport } from './push.transport';

/** Stands in while `PUSH_ENABLED` is not `true`: says how many pushes it would have sent, and sends none. */
export class LoggerPushTransport implements PushTransport {
  private readonly logger = new Logger('PushTransport');

  async send(envelopes: readonly PushEnvelope[]): Promise<readonly PushTicket[]> {
    this.logger.debug(`Push disabled: not sending ${envelopes.length} message(s)`);
    return envelopes.map(() => ({ ok: true }));
  }
}
