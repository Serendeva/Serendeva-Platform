import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExpoPushTransport } from '../expo-push.transport';

const TOKEN = 'ExponentPushToken[secret-device-token-xx]';
const ENVELOPE = { to: TOKEN, title: 'T', body: 'B', data: { type: 'avatar', targetId: 'av_1' } };

function stubFetch(response: { ok?: boolean; status?: number; body?: unknown }) {
  const fetchMock = vi.fn(async () => ({
    ok: response.ok ?? true,
    status: response.status ?? 200,
    json: async () => response.body,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ExpoPushTransport', () => {
  it('posts the messages to Expo with the access token when there is one', async () => {
    const fetchMock = stubFetch({ body: { data: [{ status: 'ok' }] } });

    await new ExpoPushTransport('expo-access').send([ENVELOPE]);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer expo-access');
    expect(JSON.parse(String(init.body))).toEqual([
      { ...ENVELOPE, sound: 'default', priority: 'high' },
    ]);
  });

  it('sends no Authorization header without an access token', async () => {
    const fetchMock = stubFetch({ body: { data: [{ status: 'ok' }] } });

    await new ExpoPushTransport('').send([ENVELOPE]);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('reads one ticket per message, with the error Expo gives for a dead phone', async () => {
    stubFetch({
      body: {
        data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
      },
    });

    const tickets = await new ExpoPushTransport('').send([ENVELOPE, ENVELOPE]);

    expect(tickets).toEqual([
      { ok: true, error: undefined },
      { ok: false, error: 'DeviceNotRegistered' },
    ]);
  });

  it('rejects, without the token in the message, when Expo answers with an error status', async () => {
    stubFetch({ ok: false, status: 503, body: {} });

    const failure = await new ExpoPushTransport('').send([ENVELOPE]).catch((err: Error) => err);

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain('503');
    expect((failure as Error).message).not.toContain(TOKEN);
  });

  it('rejects an answer that does not have one ticket per message', async () => {
    stubFetch({ body: { data: [] } });
    await expect(new ExpoPushTransport('').send([ENVELOPE])).rejects.toThrow('unexpected body');

    stubFetch({ body: { errors: [{ code: 'X' }] } });
    await expect(new ExpoPushTransport('').send([ENVELOPE])).rejects.toThrow('unexpected body');
  });
});
