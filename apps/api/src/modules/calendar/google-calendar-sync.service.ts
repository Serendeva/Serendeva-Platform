import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { CalendarConnection, Prisma } from '@serendeva/database';
import {
  GOOGLE_CALENDAR_SYNC_STATUS,
  type CalendarConnectionStatus,
  type GoogleCalendarSyncResult,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { calendarConfig } from './calendar.config';
import {
  CalendarSyncFailedException,
  CalendarSyncNotConfiguredException,
} from './exceptions/calendar.exceptions';
import {
  GOOGLE_CALENDAR_SCOPE,
  GoogleAuthorizationError,
  GoogleCalendarClient,
  GoogleCalendarUnavailableError,
  type GoogleCalendarEvent,
  type GoogleEventListing,
  type GoogleTokenSet,
} from './integrations/google-calendar.client';
import { OAuthStateSigner } from './integrations/oauth-state';
import { parseFieldEncryptionKey, TokenCipher } from './integrations/token-cipher';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Sync window: yesterday (so today's earlier events survive timezone skew) through the next 90 days. */
const SYNC_LOOKBACK_MS = DAY_MS;
const SYNC_LOOKAHEAD_MS = 90 * DAY_MS;
/**
 * Removals are only trusted this far inside the window's edges. All-day events are stored at
 * UTC midnight but Google places them in the calendar's own timezone, so near an edge "Google
 * did not return it" can just mean it fell outside the window by a few hours -- not that it
 * was deleted. No timezone is more than 14 h from UTC, so one day is a safe margin.
 */
const REMOVAL_EDGE_MARGIN_MS = DAY_MS;
/** Refresh a little before the real expiry so a token cannot die mid-request. */
const TOKEN_EXPIRY_SKEW_MS = 60_000;
const PROVIDER = 'google';

type CallbackReason =
  | 'not_configured'
  | 'invalid_state'
  | 'access_denied'
  | 'invalid_request'
  | 'exchange_rejected'
  | 'google_unavailable'
  | 'scope_denied'
  | 'no_refresh_token'
  | 'server_error';

type SyncedFields = Pick<
  GoogleCalendarEvent,
  'title' | 'description' | 'location' | 'startAt' | 'endAt' | 'isAllDay' | 'timezone'
>;

function differs(stored: SyncedFields, incoming: SyncedFields): boolean {
  return (
    stored.title !== incoming.title ||
    stored.description !== incoming.description ||
    stored.location !== incoming.location ||
    stored.isAllDay !== incoming.isAllDay ||
    stored.timezone !== incoming.timezone ||
    stored.startAt.getTime() !== incoming.startAt.getTime() ||
    (stored.endAt?.getTime() ?? null) !== (incoming.endAt?.getTime() ?? null)
  );
}

/**
 * Owns the Google Calendar connection lifecycle: consent, token storage (encrypted), sync,
 * and disconnect. Sync is one-way (Google -> us, read-only scope) and idempotent: events are
 * keyed on `(userId, googleEventId)`, so re-running it never duplicates.
 */
@Injectable()
export class GoogleCalendarSyncService {
  private readonly logger = new Logger(GoogleCalendarSyncService.name);
  private secrets: { readonly cipher: TokenCipher; readonly state: OAuthStateSigner } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleCalendarClient,
    @Inject(calendarConfig.KEY) private readonly config: ConfigType<typeof calendarConfig>,
  ) {}

  async getStatus(userId: string): Promise<CalendarConnectionStatus> {
    const connection = await this.prisma.calendarConnection.findUnique({
      where: { userId },
      select: { provider: true, lastSyncedAt: true },
    });
    return {
      connected: connection !== null,
      provider: connection?.provider ?? null,
      lastSyncedAt: connection?.lastSyncedAt?.toISOString() ?? null,
    };
  }

  /**
   * `POST /calendar/sync/google`. Not connected (or the grant has since been revoked at
   * Google) -> hands back the consent URL to open. Connected -> pulls events now.
   */
  async syncOrAuthorize(userId: string): Promise<GoogleCalendarSyncResult> {
    const { state } = this.requireSecrets();

    const connection = await this.prisma.calendarConnection.findUnique({ where: { userId } });
    if (connection) {
      try {
        return await this.runSync(connection);
      } catch (err) {
        if (err instanceof GoogleCalendarUnavailableError) throw new CalendarSyncFailedException();
        if (!(err instanceof GoogleAuthorizationError)) throw err;
        // The grant is dead. Drop the connection and what was fetched under it, then fall
        // through to a fresh consent URL so the client can reconnect in one step.
        await this.purge(userId);
      }
    }

    return {
      status: GOOGLE_CALENDAR_SYNC_STATUS.AUTHORIZATION_REQUIRED,
      authorizationUrl: this.google.buildAuthorizationUrl(state.issue(userId)),
    };
  }

  /**
   * Google's redirect back from the consent screen. Runs in the user's browser without a JWT,
   * so every outcome -- success or failure -- is reported by redirecting to the app's fixed
   * return URL with `?status=...`, never by a JSON error the browser would just display.
   */
  async completeAuthorization(params: {
    readonly code?: string;
    readonly state?: string;
    readonly error?: string;
  }): Promise<string> {
    const secrets = this.tryGetSecrets();
    if (!secrets) return this.returnUrl('not_configured');

    const userId = params.state ? secrets.state.verify(params.state) : null;
    if (!userId) return this.returnUrl('invalid_state');
    // No JWT reaches this route, so it checks the account itself (DATA_LIFECYCLE.md §4): one suspended
    // or awaiting deletion since the consent started gets no Google grant and no import (#310).
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!owner?.isActive) return this.returnUrl('invalid_state');
    if (params.error === 'access_denied') return this.returnUrl('access_denied');
    if (params.error || !params.code) return this.returnUrl('invalid_request');

    let tokens: GoogleTokenSet;
    try {
      tokens = await this.google.exchangeCode(params.code);
    } catch (err) {
      return this.returnUrl(
        err instanceof GoogleAuthorizationError ? 'exchange_rejected' : 'google_unavailable',
      );
    }

    // Google's consent screen lets the user untick individual permissions and still finish.
    if (tokens.scope && !tokens.scope.split(' ').includes(GOOGLE_CALENDAR_SCOPE)) {
      await this.revokeQuietly(tokens.refreshToken ?? tokens.accessToken);
      return this.returnUrl('scope_denied');
    }

    let connection: CalendarConnection;
    try {
      const shared = {
        accessTokenEnc: secrets.cipher.encrypt(tokens.accessToken, this.aad(userId, 'access')),
        tokenExpiresAt: tokens.expiresAt,
        scope: tokens.scope || GOOGLE_CALENDAR_SCOPE,
      };
      if (tokens.refreshToken) {
        const refreshTokenEnc = secrets.cipher.encrypt(
          tokens.refreshToken,
          this.aad(userId, 'refresh'),
        );
        connection = await this.prisma.calendarConnection.upsert({
          where: { userId },
          create: { userId, provider: PROVIDER, refreshTokenEnc, ...shared },
          update: { refreshTokenEnc, ...shared },
        });
      } else {
        // No refresh token came back: only usable if an earlier consent already stored one.
        const existing = await this.prisma.calendarConnection.findUnique({ where: { userId } });
        if (!existing) return this.returnUrl('no_refresh_token');
        connection = await this.prisma.calendarConnection.update({
          where: { userId },
          data: shared,
        });
      }
    } catch {
      // e.g. the account was deleted while the consent screen was open (FK violation).
      this.logger.warn('Failed to store Google Calendar connection');
      return this.returnUrl('server_error');
    }

    try {
      await this.runSync(connection);
    } catch {
      // The connection itself is good; the first pull can be retried from the app.
      this.logger.warn('Initial Google Calendar sync failed after connecting');
    }
    return this.returnUrl();
  }

  /**
   * Disconnects Google Calendar: revokes the grant at Google (DATA_LIFECYCLE.md §3), then
   * deletes the stored tokens and the events that were imported under that consent.
   * Idempotent. Exported for the account-deletion flow.
   */
  async disconnect(userId: string): Promise<void> {
    const connection = await this.prisma.calendarConnection.findUnique({ where: { userId } });
    if (!connection) return;

    const secrets = this.tryGetSecrets();
    if (secrets) {
      try {
        // Revoking the refresh token revokes the whole grant, access tokens included.
        await this.google.revokeToken(
          secrets.cipher.decrypt(connection.refreshTokenEnc, this.aad(userId, 'refresh')),
        );
      } catch {
        // Our copy is deleted below either way, which is what stops US using it. A grant left
        // dangling at Google has no holder; the user can also remove it from their Google account.
        this.logger.warn('Could not revoke Google Calendar grant at Google during disconnect');
      }
    }
    await this.purge(userId);
  }

  /**
   * Disconnect for account erasure (DATA_LIFECYCLE.md §4a). Unlike `disconnect`, a failed revoke is an
   * error and our stored token is kept: that token is the only way to revoke the grant later, so
   * dropping it after a Google outage would make the revocation permanently impossible. A token that
   * cannot be decrypted is the one exception (nothing could ever revoke it), and Google answering
   * "invalid grant" already counts as revoked.
   */
  async disconnectForErasure(userId: string): Promise<void> {
    const connection = await this.prisma.calendarConnection.findUnique({ where: { userId } });
    if (!connection) return;

    const secrets = this.requireSecrets();
    let refreshToken: string | null = null;
    try {
      refreshToken = secrets.cipher.decrypt(
        connection.refreshTokenEnc,
        this.aad(userId, 'refresh'),
      );
    } catch {
      this.logger.error(`Stored Google Calendar token of account ${userId} cannot be decrypted`);
    }
    if (refreshToken !== null) await this.google.revokeToken(refreshToken);
    await this.purge(userId);
  }

  private async runSync(connection: CalendarConnection): Promise<GoogleCalendarSyncResult> {
    const { userId } = connection;
    const now = Date.now();
    const range = {
      timeMin: new Date(now - SYNC_LOOKBACK_MS),
      timeMax: new Date(now + SYNC_LOOKAHEAD_MS),
    };

    let listing: GoogleEventListing;
    try {
      listing = await this.google.listEvents(await this.accessTokenFor(connection, false), range);
    } catch (err) {
      if (!(err instanceof GoogleAuthorizationError)) throw err;
      // An unexpired access token can still be rejected (e.g. revoked early): refresh once and retry.
      listing = await this.google.listEvents(await this.accessTokenFor(connection, true), range);
    }

    const incomingIds = listing.events.map((event) => event.id);
    const stored = await this.prisma.calendarEvent.findMany({
      where: {
        userId,
        OR: [
          // Rows for the events Google just returned, wherever they currently sit...
          { googleEventId: { in: incomingIds } },
          // ...plus every synced row safely inside the window, to spot ones Google no longer has.
          {
            googleEventId: { not: null },
            startAt: {
              gte: new Date(range.timeMin.getTime() + REMOVAL_EDGE_MARGIN_MS),
              lt: new Date(range.timeMax.getTime() - REMOVAL_EDGE_MARGIN_MS),
            },
          },
        ],
      },
      select: {
        id: true,
        googleEventId: true,
        title: true,
        description: true,
        location: true,
        startAt: true,
        endAt: true,
        isAllDay: true,
        timezone: true,
      },
    });
    const storedByGoogleId = new Map(stored.map((row) => [row.googleEventId, row]));

    const toCreate: Prisma.CalendarEventCreateManyInput[] = [];
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const event of listing.events) {
      // Only Google-owned fields are written. Outfit context the user added on our side
      // (occasion, dress code, indoor/outdoor, coordinates) is never touched by a sync.
      const fields: SyncedFields = {
        title: event.title,
        description: event.description,
        location: event.location,
        startAt: event.startAt,
        endAt: event.endAt,
        isAllDay: event.isAllDay,
        timezone: event.timezone,
      };
      const current = storedByGoogleId.get(event.id);
      if (!current) {
        toCreate.push({ userId, googleEventId: event.id, ...fields });
      } else if (differs(current, fields)) {
        updates.push(
          this.prisma.calendarEvent.updateMany({ where: { id: current.id, userId }, data: fields }),
        );
      }
    }

    // A truncated listing proves nothing about what is missing -- skip removals that run.
    const incoming = new Set(incomingIds);
    const staleIds = listing.complete
      ? stored
          .filter((row) => row.googleEventId && !incoming.has(row.googleEventId))
          .map((r) => r.id)
      : [];

    const lastSyncedAt = new Date();
    await this.prisma.$transaction([
      // skipDuplicates: two overlapping syncs racing on the (userId, googleEventId) unique
      // index must both succeed rather than one failing the whole batch.
      this.prisma.calendarEvent.createMany({ data: toCreate, skipDuplicates: true }),
      ...updates,
      this.prisma.calendarEvent.deleteMany({ where: { userId, id: { in: staleIds } } }),
      this.prisma.calendarConnection.updateMany({ where: { userId }, data: { lastSyncedAt } }),
    ]);

    return {
      status: GOOGLE_CALENDAR_SYNC_STATUS.SYNCED,
      imported: toCreate.length,
      updated: updates.length,
      removed: staleIds.length,
      lastSyncedAt: lastSyncedAt.toISOString(),
    };
  }

  private async accessTokenFor(
    connection: CalendarConnection,
    forceRefresh: boolean,
  ): Promise<string> {
    const { cipher } = this.requireSecrets();
    const { userId } = connection;

    const isFresh = connection.tokenExpiresAt.getTime() - Date.now() > TOKEN_EXPIRY_SKEW_MS;
    if (isFresh && !forceRefresh) {
      return this.decrypt(cipher, connection.accessTokenEnc, this.aad(userId, 'access'));
    }

    const refreshToken = this.decrypt(
      cipher,
      connection.refreshTokenEnc,
      this.aad(userId, 'refresh'),
    );
    const tokens = await this.google.refreshAccessToken(refreshToken);
    // updateMany: a disconnect racing this sync deletes the row; that must not throw P2025 here.
    await this.prisma.calendarConnection.updateMany({
      where: { userId },
      data: {
        accessTokenEnc: cipher.encrypt(tokens.accessToken, this.aad(userId, 'access')),
        tokenExpiresAt: tokens.expiresAt,
        ...(tokens.refreshToken && {
          refreshTokenEnc: cipher.encrypt(tokens.refreshToken, this.aad(userId, 'refresh')),
        }),
      },
    });
    return tokens.accessToken;
  }

  /** A stored token we can no longer read (rotated key, corrupt row) is as good as revoked. */
  private decrypt(cipher: TokenCipher, payload: string, aad: string): string {
    try {
      return cipher.decrypt(payload, aad);
    } catch {
      throw new GoogleAuthorizationError('stored token unreadable');
    }
  }

  private async purge(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.calendarEvent.deleteMany({ where: { userId, googleEventId: { not: null } } }),
      this.prisma.calendarConnection.deleteMany({ where: { userId } }),
    ]);
  }

  private async revokeQuietly(token: string): Promise<void> {
    try {
      await this.google.revokeToken(token);
    } catch {
      this.logger.warn('Could not revoke a Google token that was granted without calendar scope');
    }
  }

  private aad(userId: string, field: 'access' | 'refresh'): string {
    return `calendar_connection:${userId}:${field}`;
  }

  private returnUrl(reason?: CallbackReason): string {
    const url = new URL(this.config.appReturnUrl);
    url.searchParams.set('status', reason ? 'error' : 'connected');
    if (reason) url.searchParams.set('reason', reason);
    return url.toString();
  }

  private requireSecrets(): { readonly cipher: TokenCipher; readonly state: OAuthStateSigner } {
    const secrets = this.tryGetSecrets();
    if (!secrets) throw new CalendarSyncNotConfiguredException();
    return secrets;
  }

  /** Built on first use rather than at boot, so missing Google config never blocks the API starting. */
  private tryGetSecrets(): {
    readonly cipher: TokenCipher;
    readonly state: OAuthStateSigner;
  } | null {
    if (this.secrets) return this.secrets;
    if (!this.google.isConfigured || !this.config.fieldEncryptionKey) return null;

    let key: Buffer;
    try {
      key = parseFieldEncryptionKey(this.config.fieldEncryptionKey);
    } catch (err) {
      this.logger.error(err instanceof Error ? err.message : 'Invalid FIELD_ENCRYPTION_KEY');
      return null;
    }
    this.secrets = { cipher: new TokenCipher(key), state: new OAuthStateSigner(key) };
    return this.secrets;
  }
}
