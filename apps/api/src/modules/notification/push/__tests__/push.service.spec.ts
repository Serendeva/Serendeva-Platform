import type { PushMessage } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import type { PushTokenService } from '../push-token.service';
import { DEVICE_NOT_REGISTERED, type PushTransport } from '../push.transport';
import { PushService } from '../push.service';

const MESSAGE: PushMessage = {
  title: 'Your avatar is ready',
  body: 'Tap to see it in 3D.',
  data: { type: 'avatar', targetId: 'av_1' },
};

const tokenOf = (n: number): string => `ExponentPushToken[token-number-${n}-xxxxxxxx]`;

function make(tokens: string[], transport: Partial<PushTransport> = {}) {
  const store = {
    tokensForUser: vi.fn(async () => tokens),
    removeTokens: vi.fn(async () => undefined),
  };
  const send = vi.fn(
    transport.send ??
      (async (envelopes: readonly unknown[]) => envelopes.map(() => ({ ok: true }))),
  );
  const service = new PushService(store as unknown as PushTokenService, { send } as PushTransport);
  return { store, send, service };
}

describe('PushService.sendToUser', () => {
  it('sends the message to each registered phone', async () => {
    const { service, send } = make([tokenOf(1), tokenOf(2)]);

    await service.sendToUser('u_1', MESSAGE);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toEqual([
      { to: tokenOf(1), ...MESSAGE },
      { to: tokenOf(2), ...MESSAGE },
    ]);
  });

  it('sends nothing, and does not call out, when the account has no phone', async () => {
    const { service, send } = make([]);

    await service.sendToUser('u_1', MESSAGE);

    expect(send).not.toHaveBeenCalled();
  });

  it('splits more than a hundred phones into requests of at most a hundred', async () => {
    const { service, send } = make(Array.from({ length: 250 }, (_, i) => tokenOf(i)));

    await service.sendToUser('u_1', MESSAGE);

    expect(send.mock.calls.map(([envelopes]) => envelopes.length)).toEqual([100, 100, 50]);
  });

  it('forgets a phone Expo says is gone, and only that one', async () => {
    const { service, store } = make([tokenOf(1), tokenOf(2), tokenOf(3)], {
      send: async () => [
        { ok: true },
        { ok: false, error: DEVICE_NOT_REGISTERED },
        { ok: false, error: 'MessageRateExceeded' },
      ],
    });

    await service.sendToUser('u_1', MESSAGE);

    expect(store.removeTokens).toHaveBeenCalledWith([tokenOf(2)]);
  });

  it('never throws: a failing transport or store only logs', async () => {
    const broken = make([tokenOf(1)], {
      send: async () => {
        throw new Error('network down');
      },
    });
    await expect(broken.service.sendToUser('u_1', MESSAGE)).resolves.toBeUndefined();

    const noStore = make([]);
    noStore.store.tokensForUser.mockRejectedValue(new Error('db down'));
    await expect(noStore.service.sendToUser('u_1', MESSAGE)).resolves.toBeUndefined();
  });

  it('keeps going with the next request when one of them fails', async () => {
    let call = 0;
    const { service, send } = make(
      Array.from({ length: 150 }, (_, i) => tokenOf(i)),
      {
        send: async (envelopes) => {
          call += 1;
          if (call === 1) throw new Error('timeout');
          return envelopes.map(() => ({ ok: true }));
        },
      },
    );

    await service.sendToUser('u_1', MESSAGE);

    expect(send).toHaveBeenCalledTimes(2);
  });
});
