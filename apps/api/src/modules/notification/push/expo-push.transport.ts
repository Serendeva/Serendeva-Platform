import { z } from 'zod';
import type { PushEnvelope, PushTicket, PushTransport } from './push.transport';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const REQUEST_TIMEOUT_MS = 10_000;

const responseSchema = z.object({
  data: z.array(
    z.object({
      status: z.enum(['ok', 'error']),
      details: z.object({ error: z.string().optional() }).passthrough().optional(),
    }),
  ),
});

/**
 * Sends through Expo's push service (plain HTTPS, no server SDK). Errors thrown here carry no
 * message text from the response and no tokens: a token is a credential and must not reach a log.
 */
export class ExpoPushTransport implements PushTransport {
  constructor(private readonly accessToken: string) {}

  async send(envelopes: readonly PushEnvelope[]): Promise<readonly PushTicket[]> {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
      },
      body: JSON.stringify(
        envelopes.map((envelope) => ({
          ...envelope,
          sound: 'default',
          priority: 'high',
        })),
      ),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Expo push service answered ${response.status}`);

    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success || parsed.data.data.length !== envelopes.length) {
      throw new Error('Expo push service answered with an unexpected body');
    }
    return parsed.data.data.map((ticket) => ({
      ok: ticket.status === 'ok',
      error: ticket.details?.error,
    }));
  }
}
