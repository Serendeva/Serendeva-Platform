import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GOOGLE_CALENDAR_SCOPE,
  GoogleAuthorizationError,
  GoogleCalendarClient,
  GoogleCalendarUnavailableError,
} from '../integrations/google-calendar.client';

const CONFIG = {
  googleClientId: 'client-id',
  googleClientSecret: 'client-secret',
  googleRedirectUri: 'https://api.example.test/api/v1/calendar/sync/google/callback',
  appReturnUrl: 'serendeva://calendar/google',
  fieldEncryptionKey: '',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const RANGE = {
  timeMin: new Date('2026-07-01T00:00:00Z'),
  timeMax: new Date('2026-10-01T00:00:00Z'),
};

describe('GoogleCalendarClient', () => {
  let fetchFn: ReturnType<typeof vi.fn>;
  let client: GoogleCalendarClient;

  beforeEach(() => {
    fetchFn = vi.fn();
    client = new GoogleCalendarClient(CONFIG, fetchFn as unknown as typeof fetch);
  });

  describe('isConfigured', () => {
    it('is true only when client id, secret and redirect URI are all set', () => {
      expect(client.isConfigured).toBe(true);
      const partial = new GoogleCalendarClient(
        { ...CONFIG, googleClientSecret: '' },
        fetchFn as unknown as typeof fetch,
      );
      expect(partial.isConfigured).toBe(false);
    });
  });

  describe('buildAuthorizationUrl', () => {
    it('requests offline, read-only access and carries the state', () => {
      const url = new URL(client.buildAuthorizationUrl('signed-state'));
      expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: 'client-id',
        redirect_uri: CONFIG.googleRedirectUri,
        response_type: 'code',
        scope: GOOGLE_CALENDAR_SCOPE,
        access_type: 'offline',
        prompt: 'consent',
        state: 'signed-state',
      });
    });
  });

  describe('exchangeCode', () => {
    it('posts the code with the client credentials and returns the token set', async () => {
      fetchFn.mockResolvedValue(
        json({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 3600,
          scope: GOOGLE_CALENDAR_SCOPE,
        }),
      );

      const before = Date.now();
      const tokens = await client.exchangeCode('auth-code');

      const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://oauth2.googleapis.com/token');
      expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
        client_id: 'client-id',
        client_secret: 'client-secret',
        grant_type: 'authorization_code',
        code: 'auth-code',
        redirect_uri: CONFIG.googleRedirectUri,
      });
      expect(tokens).toMatchObject({
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        scope: GOOGLE_CALENDAR_SCOPE,
      });
      expect(tokens.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 3600_000);
    });

    it('treats a rejected code as an authorization error', async () => {
      fetchFn.mockResolvedValue(json({ error: 'invalid_grant' }, 400));
      await expect(client.exchangeCode('bad')).rejects.toBeInstanceOf(GoogleAuthorizationError);
    });
  });

  describe('refreshAccessToken', () => {
    it('returns a null refresh token when Google does not rotate it', async () => {
      fetchFn.mockResolvedValue(json({ access_token: 'access-2', expires_in: 3599 }));
      const tokens = await client.refreshAccessToken('refresh-1');
      expect(tokens.refreshToken).toBeNull();
      const [, init] = fetchFn.mock.calls[0] as [string, RequestInit];
      expect(new URLSearchParams(String(init.body)).get('grant_type')).toBe('refresh_token');
    });

    it('treats invalid_grant (consent revoked) as an authorization error', async () => {
      fetchFn.mockResolvedValue(json({ error: 'invalid_grant' }, 400));
      await expect(client.refreshAccessToken('revoked')).rejects.toBeInstanceOf(
        GoogleAuthorizationError,
      );
    });

    it('treats a malformed token response as unavailable, not as success', async () => {
      fetchFn.mockResolvedValue(json({ unexpected: true }));
      await expect(client.refreshAccessToken('r')).rejects.toBeInstanceOf(
        GoogleCalendarUnavailableError,
      );
    });
  });

  describe('revokeToken', () => {
    it('succeeds on 200 and on 400 (token already invalid at Google)', async () => {
      fetchFn.mockResolvedValueOnce(new Response(null, { status: 200 }));
      await expect(client.revokeToken('t')).resolves.toBeUndefined();
      fetchFn.mockResolvedValueOnce(json({ error: 'invalid_token' }, 400));
      await expect(client.revokeToken('t')).resolves.toBeUndefined();
    });

    it('reports a server error as unavailable', async () => {
      fetchFn.mockResolvedValue(new Response(null, { status: 503 }));
      await expect(client.revokeToken('t')).rejects.toBeInstanceOf(GoogleCalendarUnavailableError);
    });
  });

  describe('listEvents', () => {
    it('normalises timed and all-day events and skips cancelled ones', async () => {
      fetchFn.mockResolvedValue(
        json({
          timeZone: 'Asia/Colombo',
          items: [
            {
              id: 'timed',
              summary: '  Company dinner  ',
              location: 'Colombo',
              start: { dateTime: '2026-07-10T19:00:00+05:30' },
              end: { dateTime: '2026-07-10T22:00:00+05:30' },
            },
            {
              id: 'all-day',
              summary: 'Wedding',
              start: { date: '2026-07-12' },
              end: { date: '2026-07-13' },
            },
            { id: 'cancelled', status: 'cancelled', start: { date: '2026-07-14' } },
            {
              id: 'own-tz',
              start: { dateTime: '2026-07-15T09:00:00Z', timeZone: 'Europe/London' },
            },
          ],
        }),
      );

      const { events, complete } = await client.listEvents('access', RANGE);

      expect(complete).toBe(true);
      expect(events).toEqual([
        {
          id: 'timed',
          title: 'Company dinner',
          description: null,
          location: 'Colombo',
          startAt: new Date('2026-07-10T13:30:00Z'),
          endAt: new Date('2026-07-10T16:30:00Z'),
          isAllDay: false,
          timezone: 'Asia/Colombo', // falls back to the calendar's timezone
        },
        {
          id: 'all-day',
          title: 'Wedding',
          description: null,
          location: null,
          startAt: new Date('2026-07-12T00:00:00Z'),
          endAt: new Date('2026-07-13T00:00:00Z'),
          isAllDay: true,
          timezone: 'UTC',
        },
        {
          id: 'own-tz',
          title: '(No title)',
          description: null,
          location: null,
          startAt: new Date('2026-07-15T09:00:00Z'),
          endAt: null,
          isAllDay: false,
          timezone: 'Europe/London',
        },
      ]);
    });

    it('sends the bearer token and the window, expanding recurring events', async () => {
      fetchFn.mockResolvedValue(json({ items: [] }));
      await client.listEvents('access-token', RANGE);

      const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
      const parsed = new URL(url);
      expect(parsed.pathname).toBe('/calendar/v3/calendars/primary/events');
      expect(parsed.searchParams.get('singleEvents')).toBe('true');
      expect(parsed.searchParams.get('timeMin')).toBe('2026-07-01T00:00:00.000Z');
      expect(parsed.searchParams.get('timeMax')).toBe('2026-10-01T00:00:00.000Z');
      expect(init.headers).toEqual({ Authorization: 'Bearer access-token' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('follows nextPageToken until the listing is complete', async () => {
      fetchFn
        .mockResolvedValueOnce(
          json({ nextPageToken: 'p2', items: [{ id: 'a', start: { date: '2026-07-02' } }] }),
        )
        .mockResolvedValueOnce(json({ items: [{ id: 'b', start: { date: '2026-07-03' } }] }));

      const { events, complete } = await client.listEvents('access', RANGE);

      expect(events.map((e) => e.id)).toEqual(['a', 'b']);
      expect(complete).toBe(true);
      const secondUrl = new URL((fetchFn.mock.calls[1] as [string])[0]);
      expect(secondUrl.searchParams.get('pageToken')).toBe('p2');
    });

    it('reports an incomplete listing when the page cap is hit', async () => {
      fetchFn.mockImplementation(async () =>
        json({ nextPageToken: 'more', items: [{ id: 'x', start: { date: '2026-07-02' } }] }),
      );
      const { complete } = await client.listEvents('access', RANGE);
      expect(complete).toBe(false);
      expect(fetchFn).toHaveBeenCalledTimes(8);
    });

    it('truncates over-long titles to the column limits the API promises', async () => {
      fetchFn.mockResolvedValue(
        json({ items: [{ id: 'long', summary: 'x'.repeat(500), start: { date: '2026-07-02' } }] }),
      );
      const { events } = await client.listEvents('access', RANGE);
      expect(events[0]?.title).toHaveLength(120);
    });

    it('maps 401 to an authorization error', async () => {
      fetchFn.mockResolvedValue(json({ error: {} }, 401));
      await expect(client.listEvents('expired', RANGE)).rejects.toBeInstanceOf(
        GoogleAuthorizationError,
      );
    });

    it.each([500, 503, 429, 403])('maps HTTP %i to unavailable', async (status) => {
      fetchFn.mockResolvedValue(new Response(null, { status }));
      await expect(client.listEvents('access', RANGE)).rejects.toBeInstanceOf(
        GoogleCalendarUnavailableError,
      );
    });

    it('maps a timeout and a network failure to unavailable', async () => {
      fetchFn.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
      await expect(client.listEvents('access', RANGE)).rejects.toThrow('timed out');
      fetchFn.mockRejectedValueOnce(new TypeError('fetch failed'));
      await expect(client.listEvents('access', RANGE)).rejects.toThrow('network error');
    });

    it('never leaks the access token into an error message', async () => {
      fetchFn.mockRejectedValue(new Error('connect ECONNREFUSED with token super-secret-token'));
      const error = await client.listEvents('super-secret-token', RANGE).catch((e: Error) => e);
      expect((error as Error).message).not.toContain('super-secret-token');
    });
  });

  describe('circuit breaker', () => {
    it('stops calling Google after repeated failures and fails fast instead', async () => {
      fetchFn.mockResolvedValue(new Response(null, { status: 503 }));
      for (let i = 0; i < 4; i++) {
        await client.listEvents('access', RANGE).catch(() => undefined);
      }
      expect(fetchFn).toHaveBeenCalledTimes(4);

      await expect(client.listEvents('access', RANGE)).rejects.toThrow('circuit open');
      expect(fetchFn).toHaveBeenCalledTimes(4);
    });

    it('does not count a rejected grant (4xx) as Google being down', async () => {
      fetchFn.mockResolvedValue(json({ error: 'invalid_grant' }, 400));
      for (let i = 0; i < 6; i++) {
        await client.refreshAccessToken('revoked').catch(() => undefined);
      }
      expect(fetchFn).toHaveBeenCalledTimes(6);
    });
  });
});
