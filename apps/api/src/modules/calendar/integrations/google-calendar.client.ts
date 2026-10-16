import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { z } from 'zod';
import { calendarConfig } from '../calendar.config';
import { CircuitBreaker, CircuitOpenError } from './circuit-breaker';

/** Read-only access to events -- the narrowest scope that lets us list them. */
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';

/** DI token for the HTTP function, so tests fake Google instead of mocking global `fetch`. */
export const GOOGLE_CALENDAR_FETCH = Symbol('GOOGLE_CALENDAR_FETCH');
export type FetchFn = typeof fetch;

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const REQUEST_TIMEOUT_MS = 5_000; // OPERATIONS_AND_RELIABILITY.md §7
const PAGE_SIZE = 250;
const MAX_PAGES = 8; // 2000 events per sync run; beyond that the listing is reported incomplete

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 1000;
const LOCATION_MAX = 255;

/** Google is unreachable or misbehaving (timeout, network, 5xx, quota, breaker open). Retryable. */
export class GoogleCalendarUnavailableError extends Error {
  constructor(reason: string) {
    super(`Google Calendar unavailable: ${reason}`);
    this.name = 'GoogleCalendarUnavailableError';
  }
}

/** The grant is gone (user revoked access, or the token/code was rejected). Needs re-consent. */
export class GoogleAuthorizationError extends Error {
  constructor(reason: string) {
    super(`Google authorization rejected: ${reason}`);
    this.name = 'GoogleAuthorizationError';
  }
}

export interface GoogleTokenSet {
  readonly accessToken: string;
  /** Only present on the first consent (and whenever Google decides to rotate it). */
  readonly refreshToken: string | null;
  readonly expiresAt: Date;
  readonly scope: string;
}

export interface GoogleCalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly location: string | null;
  readonly startAt: Date;
  readonly endAt: Date | null;
  readonly isAllDay: boolean;
  readonly timezone: string | null;
}

export interface GoogleEventListing {
  readonly events: GoogleCalendarEvent[];
  /** False when the page cap was hit -- callers must not treat absences as deletions. */
  readonly complete: boolean;
}

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});

const eventTimeSchema = z.object({
  dateTime: z.string().optional(),
  date: z.string().optional(),
  timeZone: z.string().optional(),
});

const eventsResponseSchema = z.object({
  timeZone: z.string().optional(),
  nextPageToken: z.string().optional(),
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        status: z.string().optional(),
        summary: z.string().optional(),
        description: z.string().optional(),
        location: z.string().optional(),
        start: eventTimeSchema.optional(),
        end: eventTimeSchema.optional(),
      }),
    )
    .default([]),
});

type RawEvent = z.infer<typeof eventsResponseSchema>['items'][number];

function truncate(value: string | undefined, max: number): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

/**
 * Normalises a Google event. All-day events carry a bare `date`; they are stored as UTC midnight
 * with `timezone: 'UTC'` so the calendar day survives regardless of the reader's own timezone.
 * As in Google's API, an all-day `endAt` is exclusive (midnight after the last day).
 */
function toCalendarEvent(
  raw: RawEvent,
  calendarTimeZone: string | null,
): GoogleCalendarEvent | null {
  if (raw.status === 'cancelled' || !raw.start) return null;

  const isAllDay = Boolean(raw.start.date) && !raw.start.dateTime;
  const startAt = new Date(
    isAllDay ? `${raw.start.date}T00:00:00.000Z` : (raw.start.dateTime ?? ''),
  );
  if (Number.isNaN(startAt.getTime())) return null;

  const rawEnd = isAllDay ? raw.end?.date && `${raw.end.date}T00:00:00.000Z` : raw.end?.dateTime;
  const parsedEnd = rawEnd ? new Date(rawEnd) : null;
  const endAt = parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd : null;

  return {
    id: raw.id,
    title: truncate(raw.summary, TITLE_MAX) ?? '(No title)',
    description: truncate(raw.description, DESCRIPTION_MAX),
    location: truncate(raw.location, LOCATION_MAX),
    startAt,
    endAt,
    isAllDay,
    timezone: isAllDay ? 'UTC' : (raw.start.timeZone ?? calendarTimeZone),
  };
}

/**
 * Thin client over Google's OAuth + Calendar REST endpoints (native `fetch`, 5 s timeout,
 * circuit breaker). Knows nothing about our database -- it returns plain values and throws
 * one of two errors: unavailable (retry later) or authorization (re-consent needed).
 * Never logs tokens or response bodies.
 */
@Injectable()
export class GoogleCalendarClient {
  private readonly logger = new Logger(GoogleCalendarClient.name);
  private readonly breaker = new CircuitBreaker({
    windowMs: 30_000,
    errorThreshold: 0.5,
    minimumCalls: 4,
    resetMs: 30_000,
  });

  constructor(
    @Inject(calendarConfig.KEY) private readonly config: ConfigType<typeof calendarConfig>,
    @Inject(GOOGLE_CALENDAR_FETCH) private readonly fetchFn: FetchFn,
  ) {}

  get isConfigured(): boolean {
    const { googleClientId, googleClientSecret, googleRedirectUri } = this.config;
    return Boolean(googleClientId && googleClientSecret && googleRedirectUri);
  }

  buildAuthorizationUrl(state: string): string {
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: this.config.googleClientId,
      redirect_uri: this.config.googleRedirectUri,
      response_type: 'code',
      scope: GOOGLE_CALENDAR_SCOPE,
      // offline + consent => Google returns a refresh token even on a repeat connection.
      access_type: 'offline',
      prompt: 'consent',
      state,
    }).toString();
    return url.toString();
  }

  async exchangeCode(code: string): Promise<GoogleTokenSet> {
    return this.requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.googleRedirectUri,
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleTokenSet> {
    return this.requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  /** Revokes a token at Google (DATA_LIFECYCLE.md §3). A token Google already forgot counts as revoked. */
  async revokeToken(token: string): Promise<void> {
    const res = await this.send(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
    });
    if (!res.ok && res.status !== 400) {
      throw new GoogleCalendarUnavailableError(`revoke returned HTTP ${res.status}`);
    }
  }

  async listEvents(
    accessToken: string,
    range: { readonly timeMin: Date; readonly timeMax: Date },
  ): Promise<GoogleEventListing> {
    const events: GoogleCalendarEvent[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        singleEvents: 'true', // expand recurring series into concrete occurrences
        orderBy: 'startTime',
        timeMin: range.timeMin.toISOString(),
        timeMax: range.timeMax.toISOString(),
        maxResults: String(PAGE_SIZE),
      });
      if (pageToken) params.set('pageToken', pageToken);
      const url = new URL(EVENTS_URL);
      url.search = params.toString();

      const res = await this.send(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) throw new GoogleAuthorizationError('access token rejected');
      if (!res.ok) throw new GoogleCalendarUnavailableError(`events returned HTTP ${res.status}`);

      const parsed = eventsResponseSchema.safeParse(await this.readJson(res));
      if (!parsed.success) throw new GoogleCalendarUnavailableError('unexpected events response');

      for (const raw of parsed.data.items) {
        const event = toCalendarEvent(raw, parsed.data.timeZone ?? null);
        if (event) events.push(event);
      }

      pageToken = parsed.data.nextPageToken;
      if (!pageToken) return { events, complete: true };
    }

    this.logger.warn(`Google event listing truncated at ${MAX_PAGES} pages`);
    return { events, complete: false };
  }

  private async requestToken(params: Record<string, string>): Promise<GoogleTokenSet> {
    const res = await this.send(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.googleClientId,
        client_secret: this.config.googleClientSecret,
        ...params,
      }).toString(),
    });

    // 400/401 from the token endpoint = the code or refresh token is no good (invalid_grant,
    // revoked consent, ...). That is the user's grant being gone, not Google being down.
    if (res.status === 400 || res.status === 401) {
      throw new GoogleAuthorizationError(`token endpoint returned HTTP ${res.status}`);
    }
    if (!res.ok)
      throw new GoogleCalendarUnavailableError(`token endpoint returned HTTP ${res.status}`);

    const parsed = tokenResponseSchema.safeParse(await this.readJson(res));
    if (!parsed.success) throw new GoogleCalendarUnavailableError('unexpected token response');

    return {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token ?? null,
      expiresAt: new Date(Date.now() + parsed.data.expires_in * 1000),
      scope: parsed.data.scope ?? '',
    };
  }

  /**
   * One HTTP round trip behind the breaker. Only transport failures and 5xx/429 count against
   * it; a 4xx is Google answering correctly and is left to the caller to interpret.
   */
  private async send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.breaker.exec(async () => {
        const res = await this.fetchFn(url, {
          ...init,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (res.status >= 500 || res.status === 429) {
          throw new GoogleCalendarUnavailableError(`HTTP ${res.status}`);
        }
        return res;
      });
    } catch (err) {
      if (err instanceof GoogleCalendarUnavailableError) throw err;
      if (err instanceof CircuitOpenError) throw new GoogleCalendarUnavailableError('circuit open');
      const name = err instanceof Error ? err.name : 'unknown';
      throw new GoogleCalendarUnavailableError(
        name === 'TimeoutError' || name === 'AbortError' ? 'timed out' : 'network error',
      );
    }
  }

  private async readJson(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
}
