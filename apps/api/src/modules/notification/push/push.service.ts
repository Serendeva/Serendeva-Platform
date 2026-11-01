import { Injectable, Logger, Inject } from '@nestjs/common';
import type { PushMessage } from '@serendeva/types';
import { PushTokenService } from './push-token.service';
import {
  DEVICE_NOT_REGISTERED,
  PUSH_TRANSPORT,
  type PushEnvelope,
  type PushTransport,
} from './push.transport';

/** Expo accepts up to 100 messages per request. */
const CHUNK_SIZE = 100;

/**
 * Sends a push to every phone an account has registered. Strictly best effort, like the Socket.io
 * emitter: a failure is logged (without any token) and never reaches the caller, so a job that
 * finished is never undone by a push that did not go out. A phone Expo reports as gone is forgotten.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly tokens: PushTokenService,
    @Inject(PUSH_TRANSPORT) private readonly transport: PushTransport,
  ) {}

  async sendToUser(userId: string, message: PushMessage): Promise<void> {
    try {
      const tokens = await this.tokens.tokensForUser(userId);
      for (let start = 0; start < tokens.length; start += CHUNK_SIZE) {
        await this.sendChunk(tokens.slice(start, start + CHUNK_SIZE), message);
      }
    } catch (err) {
      this.logger.warn(`Could not push to user ${userId}: ${describe(err)}`);
    }
  }

  private async sendChunk(tokens: readonly string[], message: PushMessage): Promise<void> {
    const envelopes: PushEnvelope[] = tokens.map((to) => ({
      to,
      title: message.title,
      body: message.body,
      data: message.data,
    }));
    try {
      const tickets = await this.transport.send(envelopes);
      const gone = tokens.filter((_, i) => tickets[i]?.error === DEVICE_NOT_REGISTERED);
      await this.tokens.removeTokens(gone);
    } catch (err) {
      this.logger.warn(`A push request failed: ${describe(err)}`);
    }
  }
}

/** The error's message only: an error object can carry the request, which holds tokens. */
function describe(err: unknown): string {
  return err instanceof Error ? err.message : 'unknown error';
}
