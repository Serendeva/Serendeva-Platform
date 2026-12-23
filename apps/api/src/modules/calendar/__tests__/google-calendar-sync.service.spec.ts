import * as crypto from 'node:crypto';
import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleCalendarSyncService } from '../google-calendar-sync.service';
import { CalendarSyncFailedException } from '../exceptions/calendar.exceptions';
import {
  GOOGLE_CALENDAR_SCOPE,
  GoogleAuthorizationError,
  GoogleCalendarUnavailableError,
  type GoogleCalendarEvent,
} from '../integrations/google-calendar.client';
import { parseFieldEncryptionKey, TokenCipher } from '../integrations/token-cipher';

const KEY_HEX = crypto.randomBytes(32).toString('hex');
const CONFIG = {
  googleClientId: 'client-id',
  googleClientSecret: 'client-secret',
  googleRedirectUri: 'https://api.example.test/api/v1/calendar/sync/google/callback',
  appReturnUrl: 'serendeva://calendar/google',
  fieldEncryptionKey: KEY_HEX,
};
const cipher = new TokenCipher(parseFieldEncryptionKey(KEY_HEX));
const aad = (userId: string, field: 'access' | 'refresh') =>
  `calendar_connection:${userId}:${field}`;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type EventRow = Record<string, unknown> & {
  id: string;
  userId: string;
  googleEventId: string | null;
  startAt: Date;
  endAt: Date | null;
};
type ConnectionRow = Record<string, unknown> & { userId: string };

function googleEvent(overrides: Partial<GoogleCalendarEvent> = {}): GoogleCalendarEvent {
  return {
    id: 'g_1',
    title: 'Company dinner',
    description: null,
    location: 'Colombo',
    startAt: new Date(Date.now() + 5 * DAY),
    endAt: new Date(Date.now() + 5 * DAY + 2 * HOUR),
    isAllDay: false,
    timezone: 'Asia/Colombo',
    ...overrides,
  };
}

function makeDeps() {
  const events = new Map<string, EventRow>();
  const connections = new Map<string, ConnectionRow>();
  const switchedOff = new Set<string>();
  let seq = 0;

  const prisma = {
    calendarConnection: {
      findUnique: vi.fn(async ({ where: { userId } }: { where: { userId: string } }) => {
        return connections.get(userId) ?? null;
      }),
      upsert: vi.fn(
        async ({
          where: { userId },
          create,
          update,
        }: {
          where: { userId: string };
          create: ConnectionRow;
          update: Record<string, unknown>;
        }) => {
          const existing = connections.get(userId);
          const row = existing
            ? Object.assign(existing, update)
            : { lastSyncedAt: null, ...create };
          connections.set(userId, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where: { userId },
          data,
        }: {
          where: { userId: string };
          data: Record<string, unknown>;
        }) => Object.assign(connections.get(userId) ?? { userId }, data),
      ),
      updateMany: vi.fn(
        async ({
          where: { userId },
          data,
        }: {
          where: { userId: string };
          data: Record<string, unknown>;
        }) => {
          const row = connections.get(userId);
          if (row) Object.assign(row, data);
          return { count: row ? 1 : 0 };
        },
      ),
      deleteMany: vi.fn(async ({ where: { userId } }: { where: { userId: string } }) => {
        return { count: connections.delete(userId) ? 1 : 0 };
      }),
    },
    calendarEvent: {
      // Mirrors the real query closely enough for the diff logic: rows named by the incoming
      // ids, plus synced rows inside the removal window.
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            userId: string;
            OR: [{ googleEventId: { in: string[] } }, { startAt: { gte: Date; lt: Date } }];
          };
        }) => {
          const [byId, inWindow] = where.OR;
          return [...events.values()].filter(
            (row) =>
              row.userId === where.userId &&
              row.googleEventId !== null &&
              (byId.googleEventId.in.includes(row.googleEventId) ||
                (row.startAt >= inWindow.startAt.gte && row.startAt < inWindow.startAt.lt)),
          );
        },
      ),
      createMany: vi.fn(async ({ data }: { data: Omit<EventRow, 'id'>[] }) => {
        for (const item of data) {
          const id = `evt_${++seq}`;
          events.set(id, { id, ...item } as EventRow);
        }
        return { count: data.length };
      }),
      updateMany: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = events.get(id);
          if (row) Object.assign(row, data);
          return { count: row ? 1 : 0 };
        },
      ),
      deleteMany: vi.fn(
        async ({
          where,
        }: {
          where: { userId: string; id?: { in: string[] }; googleEventId?: { not: null } };
        }) => {
          let count = 0;
          for (const row of [...events.values()]) {
            if (row.userId !== where.userId) continue;
            const matches = where.id ? where.id.in.includes(row.id) : row.googleEventId !== null;
            if (matches) {
              events.delete(row.id);
              count++;
            }
          }
          return { count };
        },
      ),
    },
    // Every account is active unless a test switches it off (suspended, or a deletion requested).
    user: {
      findUnique: vi.fn(async ({ where: { id } }: { where: { id: string } }) =>
        switchedOff.has(id) ? { isActive: false } : { isActive: true },
      ),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };

  const google = {
    isConfigured: true,
    buildAuthorizationUrl: vi.fn(
      (state: string) => `https://accounts.google.test/auth?state=${state}`,
    ),
    exchangeCode: vi.fn(),
    refreshAccessToken: vi.fn(),
    revokeToken: vi.fn(async () => undefined),
    listEvents: vi.fn(async () => ({ events: [] as GoogleCalendarEvent[], complete: true })),
  };

  return { prisma, google, events, connections, switchedOff };
}

describe('GoogleCalendarSyncService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: GoogleCalendarSyncService;

  beforeEach(() => {
    deps = makeDeps();
    service = new GoogleCalendarSyncService(deps.prisma as never, deps.google as never, CONFIG);
  });

  function connect(userId = 'usr_1', overrides: Partial<ConnectionRow> = {}): ConnectionRow {
    const row: ConnectionRow = {
      userId,
      provider: 'google',
      accessTokenEnc: cipher.encrypt('access-live', aad(userId, 'access')),
      refreshTokenEnc: cipher.encrypt('refresh-live', aad(userId, 'refresh')),
      tokenExpiresAt: new Date(Date.now() + HOUR),
      scope: GOOGLE_CALENDAR_SCOPE,
      lastSyncedAt: null,
      ...overrides,
    };
    deps.connections.set(userId, row);
    return row;
  }

  function seedEvent(overrides: Partial<EventRow> = {}): EventRow {
    const row: EventRow = {
      id: `seed_${deps.events.size + 1}`,
      userId: 'usr_1',
      googleEventId: 'g_1',
      title: 'Company dinner',
      description: null,
      location: 'Colombo',
      startAt: new Date(Date.now() + 5 * DAY),
      endAt: new Date(Date.now() + 5 * DAY + 2 * HOUR),
      isAllDay: false,
      timezone: 'Asia/Colombo',
      ...overrides,
    };
    deps.events.set(row.id, row);
    return row;
  }

  /** Issues a real signed state by going through the not-connected path. */
  async function issueState(userId = 'usr_1'): Promise<string> {
    const result = await service.syncOrAuthorize(userId);
    if (result.status !== 'AUTHORIZATION_REQUIRED')
      throw new Error('test setup: expected consent URL');
    return new URL(result.authorizationUrl).searchParams.get('state') ?? '';
  }

  describe('getStatus', () => {
    it('reports disconnected when there is no connection', async () => {
      await expect(service.getStatus('usr_1')).resolves.toEqual({
        connected: false,
        provider: null,
        lastSyncedAt: null,
      });
    });

    it('reports the provider and last sync time, and never any token', async () => {
      connect('usr_1', { lastSyncedAt: new Date('2026-07-07T08:00:00Z') });
      const status = await service.getStatus('usr_1');
      expect(status).toEqual({
        connected: true,
        provider: 'google',
        lastSyncedAt: '2026-07-07T08:00:00.000Z',
      });
      expect(JSON.stringify(status)).not.toMatch(/token/i);
    });
  });

  describe('syncOrAuthorize -- not connected', () => {
    it('returns a consent URL carrying a state bound to the caller', async () => {
      const result = await service.syncOrAuthorize('usr_1');
      expect(result.status).toBe('AUTHORIZATION_REQUIRED');
      expect(deps.google.listEvents).not.toHaveBeenCalled();

      // The state must round-trip to the same user through the callback.
      deps.google.exchangeCode.mockResolvedValue({
        accessToken: 'a',
        refreshToken: 'r',
        expiresAt: new Date(Date.now() + HOUR),
        scope: GOOGLE_CALENDAR_SCOPE,
      });
      const state = new URL(
        (result as { authorizationUrl: string }).authorizationUrl,
      ).searchParams.get('state');
      await service.completeAuthorization({ code: 'c', state: state ?? '' });
      expect(deps.connections.has('usr_1')).toBe(true);
    });

    it('answers 503 when Google credentials are not configured', async () => {
      deps.google.isConfigured = false;
      await expect(service.syncOrAuthorize('usr_1')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('answers 503 when the field-encryption key is missing or malformed', async () => {
      for (const fieldEncryptionKey of ['', 'not-a-key']) {
        const unconfigured = new GoogleCalendarSyncService(
          deps.prisma as never,
          deps.google as never,
          {
            ...CONFIG,
            fieldEncryptionKey,
          },
        );
        await expect(unconfigured.syncOrAuthorize('usr_1')).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
      }
    });
  });

  describe('syncOrAuthorize -- connected', () => {
    it('imports new Google events and stamps lastSyncedAt', async () => {
      connect();
      deps.google.listEvents.mockResolvedValue({
        events: [googleEvent({ id: 'g_1' }), googleEvent({ id: 'g_2', title: 'Wedding' })],
        complete: true,
      });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result).toMatchObject({ status: 'SYNCED', imported: 2, updated: 0, removed: 0 });
      expect([...deps.events.values()].map((e) => e.googleEventId).sort()).toEqual(['g_1', 'g_2']);
      expect(deps.connections.get('usr_1')?.lastSyncedAt).toBeInstanceOf(Date);
      expect(deps.google.listEvents).toHaveBeenCalledWith('access-live', expect.anything());
    });

    it('is idempotent: re-syncing unchanged events writes nothing new', async () => {
      connect();
      deps.google.listEvents.mockResolvedValue({ events: [googleEvent()], complete: true });

      await service.syncOrAuthorize('usr_1');
      const second = await service.syncOrAuthorize('usr_1');

      expect(second).toMatchObject({ imported: 0, updated: 0, removed: 0 });
      expect(deps.events.size).toBe(1);
    });

    it('updates Google-owned fields but never the outfit context the user added', async () => {
      connect();
      const row = seedEvent({ occasion: 'FORMAL_EVENT', dressCode: 'Black tie', isIndoor: true });
      deps.google.listEvents.mockResolvedValue({
        events: [googleEvent({ title: 'Company dinner (moved)', location: 'Galle' })],
        complete: true,
      });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result).toMatchObject({ imported: 0, updated: 1 });
      expect(deps.events.get(row.id)).toMatchObject({
        title: 'Company dinner (moved)',
        location: 'Galle',
        occasion: 'FORMAL_EVENT',
        dressCode: 'Black tie',
        isIndoor: true,
      });
      const { data } = deps.prisma.calendarEvent.updateMany.mock.calls[0]?.[0] as {
        data: Record<string, unknown>;
      };
      expect(Object.keys(data).sort()).toEqual(
        ['description', 'endAt', 'isAllDay', 'location', 'startAt', 'timezone', 'title'].sort(),
      );
    });

    it('removes upcoming synced events that Google no longer returns', async () => {
      connect();
      const stale = seedEvent({ googleEventId: 'g_deleted' });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: true });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result).toMatchObject({ removed: 1 });
      expect(deps.events.has(stale.id)).toBe(false);
    });

    it('never removes app-created events', async () => {
      connect();
      const own = seedEvent({ googleEventId: null });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: true });

      await service.syncOrAuthorize('usr_1');

      expect(deps.events.has(own.id)).toBe(true);
    });

    it('keeps past synced events as history even though Google no longer lists them', async () => {
      connect();
      const past = seedEvent({
        googleEventId: 'g_past',
        startAt: new Date(Date.now() - 20 * DAY),
        endAt: new Date(Date.now() - 20 * DAY + HOUR),
      });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: true });

      await service.syncOrAuthorize('usr_1');

      expect(deps.events.has(past.id)).toBe(true);
    });

    it('does not treat an all-day event at the edge of the window as deleted', async () => {
      // Stored at UTC midnight but placed by Google in the calendar's timezone: a few hours
      // either side of the window edge it can legitimately be absent from the listing.
      connect();
      const edge = seedEvent({
        googleEventId: 'g_edge',
        isAllDay: true,
        startAt: new Date(Date.now() - 12 * HOUR),
        endAt: new Date(Date.now() + 12 * HOUR),
      });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: true });

      await service.syncOrAuthorize('usr_1');

      expect(deps.events.has(edge.id)).toBe(true);
    });

    it('removes nothing when the Google listing was truncated', async () => {
      connect();
      const row = seedEvent({ googleEventId: 'g_beyond_page_cap' });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: false });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result).toMatchObject({ removed: 0 });
      expect(deps.events.has(row.id)).toBe(true);
    });

    it("only ever touches the caller's rows", async () => {
      connect('usr_1');
      const other = seedEvent({ userId: 'usr_2', googleEventId: 'g_other' });
      deps.google.listEvents.mockResolvedValue({ events: [], complete: true });

      await service.syncOrAuthorize('usr_1');

      expect(deps.events.has(other.id)).toBe(true);
    });

    it('maps a Google outage to CALENDAR_SYNC_FAILED (502) and keeps the connection', async () => {
      connect();
      deps.google.listEvents.mockRejectedValue(new GoogleCalendarUnavailableError('timed out'));

      const error = await service.syncOrAuthorize('usr_1').catch((e: unknown) => e);

      expect(error).toBeInstanceOf(CalendarSyncFailedException);
      expect((error as CalendarSyncFailedException).getStatus()).toBe(HttpStatus.BAD_GATEWAY);
      expect((error as CalendarSyncFailedException).code).toBe('CALENDAR_SYNC_FAILED');
      expect(deps.connections.has('usr_1')).toBe(true);
    });
  });

  describe('token refresh', () => {
    it('refreshes an expired access token, stores it encrypted, and syncs with the new one', async () => {
      connect('usr_1', { tokenExpiresAt: new Date(Date.now() - 1000) });
      deps.google.refreshAccessToken.mockResolvedValue({
        accessToken: 'access-new',
        refreshToken: null,
        expiresAt: new Date(Date.now() + HOUR),
        scope: GOOGLE_CALENDAR_SCOPE,
      });

      await service.syncOrAuthorize('usr_1');

      expect(deps.google.refreshAccessToken).toHaveBeenCalledWith('refresh-live');
      expect(deps.google.listEvents).toHaveBeenCalledWith('access-new', expect.anything());

      const stored = deps.connections.get('usr_1');
      expect(stored?.accessTokenEnc).not.toContain('access-new');
      expect(cipher.decrypt(String(stored?.accessTokenEnc), aad('usr_1', 'access'))).toBe(
        'access-new',
      );
      // Google did not rotate the refresh token, so the stored one is untouched.
      expect(cipher.decrypt(String(stored?.refreshTokenEnc), aad('usr_1', 'refresh'))).toBe(
        'refresh-live',
      );
    });

    it('refreshes shortly BEFORE expiry rather than letting the token die mid-request', async () => {
      connect('usr_1', { tokenExpiresAt: new Date(Date.now() + 30_000) });
      deps.google.refreshAccessToken.mockResolvedValue({
        accessToken: 'access-new',
        refreshToken: null,
        expiresAt: new Date(Date.now() + HOUR),
        scope: '',
      });
      await service.syncOrAuthorize('usr_1');
      expect(deps.google.refreshAccessToken).toHaveBeenCalled();
    });

    it('stores a rotated refresh token when Google sends one', async () => {
      connect('usr_1', { tokenExpiresAt: new Date(Date.now() - 1000) });
      deps.google.refreshAccessToken.mockResolvedValue({
        accessToken: 'access-new',
        refreshToken: 'refresh-rotated',
        expiresAt: new Date(Date.now() + HOUR),
        scope: '',
      });
      await service.syncOrAuthorize('usr_1');
      expect(
        cipher.decrypt(
          String(deps.connections.get('usr_1')?.refreshTokenEnc),
          aad('usr_1', 'refresh'),
        ),
      ).toBe('refresh-rotated');
    });

    it('retries once with a forced refresh when an unexpired token is rejected', async () => {
      connect();
      deps.google.listEvents
        .mockRejectedValueOnce(new GoogleAuthorizationError('access token rejected'))
        .mockResolvedValueOnce({ events: [googleEvent()], complete: true });
      deps.google.refreshAccessToken.mockResolvedValue({
        accessToken: 'access-new',
        refreshToken: null,
        expiresAt: new Date(Date.now() + HOUR),
        scope: '',
      });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result).toMatchObject({ status: 'SYNCED', imported: 1 });
      expect(deps.google.listEvents).toHaveBeenLastCalledWith('access-new', expect.anything());
    });
  });

  describe('revoked grant', () => {
    beforeEach(() => {
      connect('usr_1', { tokenExpiresAt: new Date(Date.now() - 1000) });
      deps.google.refreshAccessToken.mockRejectedValue(
        new GoogleAuthorizationError('invalid_grant'),
      );
    });

    it('drops the dead connection and its imported events, and offers reconnection', async () => {
      const synced = seedEvent({ googleEventId: 'g_1' });
      const own = seedEvent({ googleEventId: null });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result.status).toBe('AUTHORIZATION_REQUIRED');
      expect(deps.connections.has('usr_1')).toBe(false);
      expect(deps.events.has(synced.id)).toBe(false);
      expect(deps.events.has(own.id)).toBe(true);
    });
  });

  describe('unreadable stored token', () => {
    it('is treated like a revoked grant instead of a 500', async () => {
      // e.g. FIELD_ENCRYPTION_KEY was rotated: neither stored token decrypts any more.
      connect('usr_1', {
        accessTokenEnc: cipher.encrypt('access-live', 'some-other-context'),
        refreshTokenEnc: cipher.encrypt('refresh-live', 'some-other-context'),
      });

      const result = await service.syncOrAuthorize('usr_1');

      expect(result.status).toBe('AUTHORIZATION_REQUIRED');
      expect(deps.connections.has('usr_1')).toBe(false);
      expect(deps.google.listEvents).not.toHaveBeenCalled();
      expect(deps.google.refreshAccessToken).not.toHaveBeenCalled();
    });
  });

  describe('completeAuthorization (OAuth callback)', () => {
    const tokens = {
      accessToken: 'access-fresh',
      refreshToken: 'refresh-fresh',
      expiresAt: new Date(Date.now() + HOUR),
      scope: `openid ${GOOGLE_CALENDAR_SCOPE}`,
    };

    it('stores the tokens encrypted, runs the first sync, and redirects to the app', async () => {
      const state = await issueState('usr_1');
      deps.google.exchangeCode.mockResolvedValue(tokens);
      deps.google.listEvents.mockResolvedValue({ events: [googleEvent()], complete: true });

      const url = await service.completeAuthorization({ code: 'auth-code', state });

      expect(url).toBe('serendeva://calendar/google?status=connected');
      expect(deps.google.exchangeCode).toHaveBeenCalledWith('auth-code');

      const stored = deps.connections.get('usr_1');
      expect(JSON.stringify(stored)).not.toContain('access-fresh');
      expect(JSON.stringify(stored)).not.toContain('refresh-fresh');
      expect(cipher.decrypt(String(stored?.refreshTokenEnc), aad('usr_1', 'refresh'))).toBe(
        'refresh-fresh',
      );
      expect(deps.events.size).toBe(1);
    });

    it('still reports connected when only the first sync fails', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockResolvedValue(tokens);
      deps.google.listEvents.mockRejectedValue(new GoogleCalendarUnavailableError('timed out'));

      const url = await service.completeAuthorization({ code: 'c', state });

      expect(url).toBe('serendeva://calendar/google?status=connected');
      expect(deps.connections.has('usr_1')).toBe(true);
    });

    it.each([
      ['a missing state', { code: 'c' }],
      ['a forged state', { code: 'c', state: 'forged.signature' }],
    ])('rejects %s without contacting Google', async (_label, params) => {
      const url = await service.completeAuthorization(params);
      expect(url).toBe('serendeva://calendar/google?status=error&reason=invalid_state');
      expect(deps.google.exchangeCode).not.toHaveBeenCalled();
      expect(deps.connections.size).toBe(0);
    });

    it('refuses an account switched off after the consent started, before contacting Google (#310)', async () => {
      const state = await issueState('usr_1');
      deps.switchedOff.add('usr_1');
      deps.google.exchangeCode.mockResolvedValue(tokens);

      const url = await service.completeAuthorization({ code: 'c', state });

      expect(url).toBe('serendeva://calendar/google?status=error&reason=invalid_state');
      expect(deps.google.exchangeCode).not.toHaveBeenCalled();
      expect(deps.connections.size).toBe(0);
    });

    it("connects the account the state was issued for, whoever's browser completes it", async () => {
      const state = await issueState('usr_attacker');
      deps.google.exchangeCode.mockResolvedValue(tokens);

      await service.completeAuthorization({ code: 'c', state });

      expect([...deps.connections.keys()]).toEqual(['usr_attacker']);
    });

    it('reports access_denied when the user cancels on the consent screen', async () => {
      const state = await issueState();
      const url = await service.completeAuthorization({ error: 'access_denied', state });
      expect(url).toBe('serendeva://calendar/google?status=error&reason=access_denied');
      expect(deps.google.exchangeCode).not.toHaveBeenCalled();
    });

    it('reports invalid_request when there is no code', async () => {
      const state = await issueState();
      await expect(service.completeAuthorization({ state })).resolves.toContain(
        'reason=invalid_request',
      );
    });

    it('reports exchange_rejected for a bad or replayed code', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockRejectedValue(new GoogleAuthorizationError('invalid_grant'));
      await expect(service.completeAuthorization({ code: 'used', state })).resolves.toContain(
        'reason=exchange_rejected',
      );
    });

    it('reports google_unavailable when Google is down', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockRejectedValue(new GoogleCalendarUnavailableError('timed out'));
      await expect(service.completeAuthorization({ code: 'c', state })).resolves.toContain(
        'reason=google_unavailable',
      );
    });

    it('refuses and revokes a grant where the user unticked calendar access', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockResolvedValue({ ...tokens, scope: 'openid email' });

      const url = await service.completeAuthorization({ code: 'c', state });

      expect(url).toContain('reason=scope_denied');
      expect(deps.google.revokeToken).toHaveBeenCalledWith('refresh-fresh');
      expect(deps.connections.size).toBe(0);
    });

    it('refuses a first connection that comes back without a refresh token', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockResolvedValue({ ...tokens, refreshToken: null });
      await expect(service.completeAuthorization({ code: 'c', state })).resolves.toContain(
        'reason=no_refresh_token',
      );
    });

    it('reports server_error if the connection cannot be stored', async () => {
      const state = await issueState();
      deps.google.exchangeCode.mockResolvedValue(tokens);
      deps.prisma.calendarConnection.upsert.mockRejectedValue(new Error('FK violation'));
      await expect(service.completeAuthorization({ code: 'c', state })).resolves.toContain(
        'reason=server_error',
      );
    });

    it('reports not_configured when Google sync is not set up', async () => {
      deps.google.isConfigured = false;
      await expect(service.completeAuthorization({ code: 'c', state: 's' })).resolves.toContain(
        'reason=not_configured',
      );
    });
  });

  describe('disconnect', () => {
    it('revokes the grant at Google, then deletes the tokens and the imported events', async () => {
      connect();
      const synced = seedEvent({ googleEventId: 'g_1' });
      const own = seedEvent({ googleEventId: null });

      await service.disconnect('usr_1');

      expect(deps.google.revokeToken).toHaveBeenCalledWith('refresh-live');
      expect(deps.connections.has('usr_1')).toBe(false);
      expect(deps.events.has(synced.id)).toBe(false);
      expect(deps.events.has(own.id)).toBe(true);
    });

    it('still deletes our copy when Google cannot be reached to revoke', async () => {
      connect();
      deps.google.revokeToken.mockRejectedValue(new GoogleCalendarUnavailableError('timed out'));

      await expect(service.disconnect('usr_1')).resolves.toBeUndefined();

      expect(deps.connections.has('usr_1')).toBe(false);
    });

    it('is a no-op when nothing is connected', async () => {
      await expect(service.disconnect('usr_1')).resolves.toBeUndefined();
      expect(deps.google.revokeToken).not.toHaveBeenCalled();
    });
  });

  describe('disconnectForErasure', () => {
    it('revokes the grant at Google, then deletes the tokens and imported events', async () => {
      connect();
      const synced = seedEvent({ googleEventId: 'g_1' });

      await service.disconnectForErasure('usr_1');

      expect(deps.google.revokeToken).toHaveBeenCalledWith('refresh-live');
      expect(deps.connections.has('usr_1')).toBe(false);
      expect(deps.events.has(synced.id)).toBe(false);
    });

    it('keeps the stored token and fails when Google cannot be reached, so a later run can still revoke the grant', async () => {
      connect();
      deps.google.revokeToken.mockRejectedValue(new GoogleCalendarUnavailableError('timed out'));

      await expect(service.disconnectForErasure('usr_1')).rejects.toBeInstanceOf(
        GoogleCalendarUnavailableError,
      );
      expect(deps.connections.has('usr_1')).toBe(true);
    });

    it('keeps the stored token and fails when the encryption key is not configured', async () => {
      connect();
      const unconfigured = new GoogleCalendarSyncService(
        deps.prisma as never,
        deps.google as never,
        {
          ...CONFIG,
          fieldEncryptionKey: '',
        },
      );
      await expect(unconfigured.disconnectForErasure('usr_1')).rejects.toThrow();
      expect(deps.connections.has('usr_1')).toBe(true);
      expect(deps.google.revokeToken).not.toHaveBeenCalled();
    });

    it('still erases our copy when the stored token cannot be decrypted (nothing could ever revoke it)', async () => {
      connect('usr_1', { refreshTokenEnc: 'garbage-not-ciphertext' });
      await expect(service.disconnectForErasure('usr_1')).resolves.toBeUndefined();
      expect(deps.connections.has('usr_1')).toBe(false);
    });

    it('is a no-op when nothing is connected', async () => {
      await expect(service.disconnectForErasure('usr_1')).resolves.toBeUndefined();
      expect(deps.google.revokeToken).not.toHaveBeenCalled();
    });
  });
});
