import {
  changePasswordSchema,
  updateProfileSchema,
  updateGarmentSchema,
  updatePreferencesSchema,
  upsertBodyMetricsSchema,
  type AuthResponse,
  type DataExportStatusResponse,
  type AvatarResponse,
  type BodyMetricsResponse,
  type CalendarEvent,
  type JobResponse,
  type OutfitResponse,
  type PreferencesResponse,
  type ScheduleEntry,
  type Season,
  type UserProfileResponse,
} from '@serendeva/types';
import type { Garment } from '../../src/features/wardrobe/types';
import { routeAnalysis, wearOutfit } from './backend-analysis';
import { exportRoute } from './backend-export';
import { SEED_SEASONS, listGarments } from './backend-garments';
import {
  eventSuggestionsFrom,
  routeEventSuggestions,
} from './backend-event-suggestions';
import { deviceZone, routeSchedule, seedSchedule } from './backend-schedule';
import { fail, ok, respond, type FakeResponse, type FetchMock } from './http';

type Failure = FakeResponse | 'network' | 'hang';

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: unknown;
  /** The request headers as the client sent them (bearer token, Idempotency-Key). */
  readonly headers: Readonly<Record<string, string>>;
}

function ready(
  id: string,
  name: string,
  category: NonNullable<Garment['category']>,
  style: Garment['style'],
  primaryColor: string,
  wearCount: number,
  isFavorite = false,
): Garment {
  return {
    id,
    name,
    category,
    style,
    primaryColor,
    processedImageUrl: null,
    thumbnailUrl: null,
    wearCount,
    lastWornAt: wearCount > 0 ? '2026-09-28T09:00:00.000Z' : null,
    isFavorite,
    status: 'READY',
  };
}

/** Fourteen garments covering every status, most categories, and three favourites. */
export function seedGarments(): Garment[] {
  return [
    {
      id: 'gar_processing',
      name: null,
      category: null,
      style: null,
      primaryColor: null,
      processedImageUrl: null,
      thumbnailUrl: null,
      wearCount: 0,
      lastWornAt: null,
      isFavorite: false,
      status: 'PROCESSING',
    },
    ready(
      'gar_oxford',
      'Blue Oxford Shirt',
      'TOP',
      'SMART_CASUAL',
      '#4A90D9',
      12,
      true,
    ),
    ready('gar_linen', 'White Linen Shirt', 'TOP', 'CASUAL', '#F2F0EB', 7),
    ready('gar_tee', 'Black Crew Tee', 'TOP', 'CASUAL', '#1C1C1C', 21),
    {
      ...ready('gar_polo', 'Striped Polo', 'TOP', 'CASUAL', '#7A8B99', 0),
      status: 'FAILED',
    },
    ready(
      'gar_jeans',
      'Indigo Slim Jeans',
      'BOTTOM',
      'CASUAL',
      '#2F3E5C',
      30,
      true,
    ),
    ready(
      'gar_trousers',
      'Charcoal Trousers',
      'BOTTOM',
      'FORMAL',
      '#3B3B3F',
      9,
    ),
    ready(
      'gar_dress',
      'Emerald Wrap Dress',
      'DRESS',
      'FORMAL',
      '#1F7A5C',
      3,
      true,
    ),
    ready(
      'gar_coat',
      'Camel Wool Coat',
      'OUTERWEAR',
      'SMART_CASUAL',
      '#B88A5A',
      5,
    ),
    ready('gar_blazer', 'Navy Blazer', 'OUTERWEAR', 'FORMAL', '#1F2A44', 6),
    ready(
      'gar_sneakers',
      'White Leather Sneakers',
      'FOOTWEAR',
      'CASUAL',
      '#EDEDED',
      40,
    ),
    ready('gar_derby', 'Brown Derby Shoes', 'FOOTWEAR', 'FORMAL', '#5A3A22', 4),
    ready('gar_scarf', 'Silk Scarf', 'ACCESSORY', null, '#C8A96E', 2),
    ready(
      'gar_shorts',
      'Running Shorts',
      'ACTIVEWEAR',
      'SPORTY',
      '#E4572E',
      15,
    ),
  ];
}

/**
 * An in-memory stand-in for the API behind `fetch`: answers the session refresh and the
 * wardrobe endpoints with the real envelope, pagination and status codes, records every
 * request, and can be told to fail or stall a route.
 */
export const READY_AVATAR: AvatarResponse = {
  id: 'av_1',
  status: 'READY',
  meshUrl:
    'https://r2.example.test/users/usr_1/avatar/av_1/model.glb?X-Amz-Signature=abc',
  thumbnailUrl:
    'https://r2.example.test/users/usr_1/avatar/av_1/thumb.webp?X-Amz-Signature=abc',
  polyCount: 15000,
  processedAt: '2026-10-16T09:00:00.000Z',
};

/** Today's suggestions as the API returns them: best match first, one without a score or occasion. */
export function seedOutfits(): OutfitResponse[] {
  const piece = (id: string, name: string, category: 'TOP' | 'BOTTOM') => ({
    id: `item_${id}`,
    category,
    garment: {
      id,
      name,
      status: 'READY' as const,
      thumbnailUrl: `https://r2.example.test/${id}/thumb.webp?X-Amz-Signature=abc`,
      processedImageUrl: null,
    },
    catalogItemId: null,
  });
  const base = {
    source: 'WARDROBE' as const,
    isGenerated: true,
    previewUrl: null,
    createdAt: '2026-10-22T08:00:00.000Z',
  };
  return [
    {
      ...base,
      id: 'out_smart',
      name: 'Smart casual',
      occasion: 'WORK',
      matchScore: 95.6,
      isSaved: false,
      reasoning: 'Navy and stone read as put together without trying too hard.',
      items: [
        piece('gar_oxford', 'Blue Oxford Shirt', 'TOP'),
        piece('gar_chinos', 'Camel Chinos', 'BOTTOM'),
      ],
    },
    {
      ...base,
      id: 'out_linen',
      name: 'Linen weekend',
      occasion: 'CASUAL_OUTING',
      matchScore: 92.4,
      isSaved: false,
      items: [piece('gar_linen', 'White Linen Shirt', 'TOP')],
    },
    {
      ...base,
      id: 'out_plain',
      name: null,
      occasion: null,
      matchScore: null,
      isSaved: false,
      items: [piece('gar_tee', 'Grey Tee', 'TOP')],
    },
  ];
}

/** A local time `days` days from now, as the ISO string the API sends. */
function localTime(days: number, hour: number, minute = 0): string {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + days,
    hour,
    minute,
  ).toISOString();
}

export function calendarEvent(
  fields: Pick<CalendarEvent, 'id' | 'title' | 'startAt'> &
    Partial<CalendarEvent>,
): CalendarEvent {
  return {
    description: null,
    endAt: null,
    isAllDay: false,
    location: null,
    latitude: null,
    longitude: null,
    isIndoor: null,
    occasion: null,
    dressCode: null,
    timezone: null,
    source: 'APP',
    createdAt: '2026-10-20T08:00:00.000Z',
    updatedAt: '2026-10-20T08:00:00.000Z',
    ...fields,
  };
}

/** What the person has coming up: a full day with a planned outfit, an evening with none, a Google all-day event. */
function seedEvents(): CalendarEvent[] {
  return [
    calendarEvent({
      id: 'evt_offsite',
      title: 'Team offsite',
      startAt: localTime(0, 9),
      endAt: localTime(0, 17),
      location: 'Colombo',
      occasion: 'WORK',
      dressCode: 'Smart casual',
      timezone: deviceZone(),
    }),
    calendarEvent({
      id: 'evt_dinner',
      title: 'Dinner with Maya',
      startAt: localTime(1, 19, 30),
      occasion: 'CASUAL_OUTING',
      timezone: deviceZone(),
    }),
    calendarEvent({
      id: 'evt_wedding',
      title: 'Nimali’s wedding',
      startAt: localTime(3, 0),
      endAt: localTime(4, 0),
      isAllDay: true,
      occasion: 'WEDDING',
      source: 'GOOGLE',
      timezone: deviceZone(),
    }),
  ];
}

/** Measurements a person has saved: height and weight (with a decimal), and an inseam from the extra ones. */
export function savedMetrics(): BodyMetricsResponse {
  return {
    id: 'bm_1',
    height: 172,
    weight: 64.5,
    chest: null,
    waist: null,
    hips: null,
    shoulderWidth: null,
    armLength: null,
    inseam: 78,
    neckCirc: null,
    footLength: null,
    footWidth: null,
    source: 'manual',
    confidence: null,
    updatedAt: '2026-10-22T09:00:00.000Z',
  };
}

/** The password the fake backend accepts when an action asks for the account password again. */
export const TEST_PASSWORD = 'correct-horse';

export const TRY_ON_JOB_ID = 'job_try_1';
export const TRY_ON_PREVIEW_URL =
  'https://r2.example.test/users/usr_1/outfits/out_smart/try-on/preview.webp?X-Amz-Signature=abc';

export function fakeBackend(
  fetchMock: FetchMock,
  garments: Garment[] = seedGarments(),
  avatar: AvatarResponse | null = null,
) {
  const state: {
    garments: Garment[];
    /** Each garment's seasons, which the list can filter by (see backend-garments.ts). */
    seasons: Map<string, readonly Season[]>;
    nextId: number;
    avatar: AvatarResponse | null;
    activeJobs: JobResponse[];
    /** Whether the person has allowed body data; defaults to true so avatar tests start unblocked. */
    bodyDataConsent: boolean;
    /**
     * The signed-in account as `GET /users/me` shows it and `PATCH /users/me` edits it.
     * `hasPassword: false` is a Google-only account; `password` is what the API accepts as the current one.
     */
    account: {
      firstName: string;
      lastName: string;
      skinTone: string | null;
      hasPassword: boolean;
      password: string;
    };
    /** `/users/me/body-metrics`: null until the person has saved some. */
    bodyMetrics: BodyMetricsResponse | null;
    /** Refresh tokens the API has seen, and the ones it has revoked (a password change revokes them all). */
    refreshTokens: { seen: Set<string>; revoked: Set<string> };
    /** Expo push tokens the API holds for this account (a password change deletes them all). */
    pushTokens: Set<string>;
    /** `/users/me/preferences`: empty lists and `updatedAt: null` until the first save. */
    preferences: PreferencesResponse;
    /** `GET /outfits/suggestions/daily`: ready with these, still being made (202), or ready and empty. */
    suggestions: {
      mode: 'ready' | 'generating' | 'empty';
      outfits: OutfitResponse[];
    };
    /** `POST /outfits/suggestions/event` (see backend-event-suggestions.ts). */
    eventSuggestions: {
      mode: 'ready' | 'generating' | 'empty';
      outfits: OutfitResponse[];
      jobStatus: 'PROCESSING' | 'FAILED';
    };
    /**
     * `POST /avatar/try-on`: a render that is already made answers 200, otherwise a job is
     * queued (202) and `GET /jobs/:jobId` reports `job`.
     */
    tryOn: {
      isRendered: boolean;
      scene?: { readonly url: string | null; readonly isRendered: boolean };
      job: Pick<JobResponse, 'status' | 'error'>;
    };
    /** The newest export of this account; no file contents are kept by the mobile API. */
    dataExport: DataExportStatusResponse | null;
    /** `GET /calendar/events`, and the planned outfits `GET /schedule` lists (see backend-schedule.ts). */
    events: CalendarEvent[];
    schedule: ScheduleEntry[];
    /**
     * Google Calendar: `connected` once a sync has gone through; `allowed` is whether the person
     * has said yes on Google's page (until then a sync answers with the page to open).
     */
    google: {
      connected: boolean;
      allowed: boolean;
      lastSyncedAt: string | null;
    };
  } = {
    garments: [...garments],
    seasons: new Map(Object.entries(SEED_SEASONS)),
    nextId: 1,
    avatar,
    activeJobs: [],
    bodyDataConsent: true,
    account: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      skinTone: null,
      hasPassword: true,
      password: TEST_PASSWORD,
    },
    bodyMetrics: null,
    preferences: { preferredStyles: [], dislikedColors: [], updatedAt: null },
    refreshTokens: { seen: new Set(['refresh-1']), revoked: new Set() },
    pushTokens: new Set(),
    suggestions: { mode: 'ready', outfits: seedOutfits() },
    eventSuggestions: {
      mode: 'ready',
      outfits: eventSuggestionsFrom(seedOutfits()),
      jobStatus: 'PROCESSING',
    },
    tryOn: { isRendered: false, job: { status: 'QUEUED', error: null } },
    dataExport: null,
    events: seedEvents(),
    schedule: [],
    google: { connected: false, allowed: false, lastSyncedAt: null },
  };
  state.schedule = seedSchedule(state.events, state.suggestions.outfits);
  const requests: RecordedRequest[] = [];
  const failures = new Map<string, { failure: Failure; times: number }>();
  const holds = new Map<string, Promise<void>>();
  /** Which outfits were worn on which UTC day: the API counts one wear per outfit per day. */
  const wornDays = new Set<string>();

  function find(id: string): Garment | undefined {
    return state.garments.find(g => g.id === id);
  }

  function profile(): UserProfileResponse {
    return {
      id: 'usr_1',
      email: 'ada@example.com',
      firstName: state.account.firstName,
      lastName: state.account.lastName,
      role: 'CONSUMER',
      isVerified: true,
      hasPassword: state.account.hasPassword,
      skinTone: state.account.skinTone,
      bodyDataConsent: state.bodyDataConsent,
      createdAt: '2026-10-18T08:00:00.000Z',
    };
  }

  function route(
    method: string,
    path: string,
    query: URLSearchParams,
    body: unknown,
  ): FakeResponse {
    if (method === 'POST' && path === '/auth/refresh') {
      const { refreshToken } = body as { refreshToken: string };
      if (state.refreshTokens.revoked.has(refreshToken)) {
        return fail(
          401,
          'AUTH_REFRESH_TOKEN_INVALID',
          'Refresh token invalid, expired or already used.',
        );
      }
      // Tokens rotate: each answer is a new pair (the first is access-2 / refresh-2).
      const number = state.refreshTokens.seen.size + 1;
      state.refreshTokens.seen.add(`refresh-${number}`);
      return ok({
        accessToken: `access-${number}`,
        refreshToken: `refresh-${number}`,
      });
    }
    if (method === 'POST' && path === '/auth/change-password') {
      const input = changePasswordSchema.safeParse(body);
      if (!input.success) {
        return fail(400, 'VALIDATION_ERROR', 'Validation failed');
      }
      const { currentPassword, newPassword } = input.data;
      // Settled first, before the password is checked, so it costs no attempt.
      if (newPassword === currentPassword) {
        return fail(400, 'PASSWORD_UNCHANGED', 'Choose a different password.');
      }
      if (
        !state.account.hasPassword ||
        currentPassword !== state.account.password
      ) {
        return fail(403, 'REAUTH_FAILED', 'Could not confirm your identity.');
      }
      state.account.password = newPassword;
      // Every session ends, the account's push tokens go, and the caller gets one fresh session.
      for (const token of state.refreshTokens.seen) {
        state.refreshTokens.revoked.add(token);
      }
      state.pushTokens.clear();
      const number = state.refreshTokens.seen.size + 1;
      state.refreshTokens.seen.add(`refresh-${number}`);
      const response: AuthResponse = {
        user: {
          id: 'usr_1',
          email: 'ada@example.com',
          firstName: state.account.firstName,
          lastName: state.account.lastName,
          role: 'CONSUMER',
          isVerified: true,
        },
        accessToken: `access-${number}`,
        refreshToken: `refresh-${number}`,
      };
      return ok(response);
    }
    if (path === '/notifications/push-tokens') {
      // Registering and unregistering a phone: nothing comes back.
      const token = (body as { token?: string } | undefined)?.token ?? '';
      if (method === 'POST') state.pushTokens.add(token);
      else state.pushTokens.delete(token);
      return respond(204);
    }
    if (method === 'POST' && path === '/auth/logout') return respond(204);
    if (
      method === 'POST' &&
      [
        '/auth/verify-email',
        '/auth/forgot-password',
        '/auth/reset-password',
      ].includes(path)
    ) {
      // These answer with a bare { success: true }: no envelope data.
      return respond(200, { success: true });
    }
    if (path === '/users/me/data-export') return exportRoute(method, state);
    if (method === 'GET' && path === '/users/me') return ok(profile());
    if (method === 'PATCH' && path === '/users/me') {
      // Like the API: unknown keys (role, email...) are ignored, the rest is validated.
      const input = updateProfileSchema.safeParse(body);
      if (!input.success) {
        return fail(400, 'VALIDATION_ERROR', 'Validation failed');
      }
      const { firstName, lastName, skinTone } = input.data;
      if (firstName !== undefined) state.account.firstName = firstName;
      if (lastName !== undefined) state.account.lastName = lastName;
      if (skinTone !== undefined) state.account.skinTone = skinTone;
      return ok(profile());
    }
    if (method === 'DELETE' && path === '/users/me') {
      const { password } = body as { password?: string };
      if (password !== state.account.password) {
        return fail(403, 'REAUTH_FAILED', 'Could not confirm your identity.');
      }
      return respond(202, {
        success: true,
        data: {
          status: 'PENDING_DELETION',
          requestedAt: '2026-10-21T12:00:00.000Z',
          purgeAt: '2026-11-20T12:00:00.000Z',
        },
      });
    }
    if (method === 'PUT' && path === '/users/me/consents/body-data') {
      const { granted } = body as { granted: boolean };
      state.bodyDataConsent = granted;
      return ok({
        bodyDataConsent: granted,
        grantedAt: granted ? '2026-10-22T08:00:00.000Z' : null,
      });
    }
    if (path === '/users/me/preferences') {
      if (method === 'GET') return ok(state.preferences);
      if (method === 'PUT') {
        // Like the API: an empty body, an unknown key, an unknown style, a bad or repeated colour
        // or too many entries are all refused, and nothing is saved.
        const input = updatePreferencesSchema.safeParse(body);
        if (!input.success) {
          return fail(400, 'VALIDATION_ERROR', 'Validation failed');
        }
        // A list that is sent replaces the stored one; one that is left out stays.
        const next = {
          preferredStyles:
            input.data.preferredStyles ?? state.preferences.preferredStyles,
          dislikedColors:
            input.data.dislikedColors ?? state.preferences.dislikedColors,
        };
        const isChange =
          JSON.stringify(next) !==
          JSON.stringify({
            preferredStyles: state.preferences.preferredStyles,
            dislikedColors: state.preferences.dislikedColors,
          });
        state.preferences = { ...next, updatedAt: '2026-10-23T09:00:00.000Z' };
        // The next daily request starts a new run (202) when the stored preferences differ from
        // the ones today's finished run was built from; it stays that way until the test lets it finish.
        if (isChange && state.suggestions.mode === 'ready') {
          state.suggestions.mode = 'generating';
        }
        return ok(state.preferences);
      }
    }
    if (path === '/users/me/body-metrics') {
      if (method === 'GET') {
        return state.bodyMetrics
          ? ok(state.bodyMetrics)
          : fail(404, 'BODY_METRICS_NOT_FOUND', 'No body metrics on file.');
      }
      if (method === 'DELETE') {
        // Idempotent, and needs no consent.
        state.bodyMetrics = null;
        return respond(204);
      }
      if (method === 'PUT') {
        if (!state.bodyDataConsent) {
          return fail(403, 'CONSENT_REQUIRED', 'Body-data consent required.');
        }
        const input = upsertBodyMetricsSchema.safeParse(body);
        if (!input.success) {
          return fail(400, 'VALIDATION_ERROR', 'Validation failed');
        }
        // Omitted = unchanged, null = cleared; a first write needs at least one value.
        const given = Object.entries(input.data).filter(
          ([, value]) => value !== undefined,
        );
        if (!state.bodyMetrics && given.every(([, value]) => value === null)) {
          return fail(400, 'VALIDATION_ERROR', 'Validation failed');
        }
        state.bodyMetrics = {
          id: state.bodyMetrics?.id ?? 'bm_1',
          height: null,
          weight: null,
          chest: null,
          waist: null,
          hips: null,
          shoulderWidth: null,
          armLength: null,
          inseam: null,
          neckCirc: null,
          footLength: null,
          footWidth: null,
          ...state.bodyMetrics,
          ...Object.fromEntries(given),
          source: 'manual',
          confidence: null,
          updatedAt: '2026-10-23T09:00:00.000Z',
        };
        return ok(state.bodyMetrics);
      }
    }
    if (path === '/avatar') {
      if (method === 'GET') {
        return state.avatar
          ? ok(state.avatar)
          : fail(404, 'AVATAR_NOT_FOUND', "Avatar doesn't exist.");
      }
      if (method === 'POST') {
        // Like the API, the consent check runs before the upload is read.
        if (!state.bodyDataConsent) {
          return fail(403, 'CONSENT_REQUIRED', 'Body-data consent required.');
        }
        // No photos is allowed: the avatar is then built from the saved body metrics.
        const form = body as { get(name: string): unknown } | undefined;
        if (!form?.get('frontPhoto') && !state.bodyMetrics) {
          return fail(
            400,
            'VALIDATION_ERROR',
            'frontPhoto is required when no existing body metrics are on file',
          );
        }
        if (
          state.avatar &&
          ['PENDING', 'GENERATING'].includes(state.avatar.status)
        ) {
          return fail(409, 'AVATAR_NOT_READY', 'Avatar still processing.');
        }
        state.avatar = {
          id: state.avatar?.id ?? 'av_1',
          status: 'GENERATING',
          meshUrl: null,
          thumbnailUrl: null,
          polyCount: null,
          processedAt: null,
        };
        return respond(202, { success: true, data: state.avatar });
      }
      if (method === 'DELETE') {
        if (!state.avatar) {
          return fail(404, 'AVATAR_NOT_FOUND', "Avatar doesn't exist.");
        }
        state.avatar = null;
        return respond(204);
      }
    }
    if (method === 'GET' && path === '/outfits/suggestions/daily') {
      if (state.suggestions.mode === 'generating') {
        return respond(202, { success: true, data: { jobId: 'job_out_1' } });
      }
      return ok(
        state.suggestions.mode === 'empty' ? [] : state.suggestions.outfits,
      );
    }
    if (method === 'GET' && path === '/outfits') {
      const saved = state.suggestions.outfits.filter(o => o.isSaved);
      const matching =
        query.get('isSaved') === 'true'
          ? saved
          : [...state.suggestions.outfits];
      const pageSize = Number(query.get('pageSize') ?? 20);
      const page = Number(query.get('page') ?? 1);
      return ok(matching.slice((page - 1) * pageSize, page * pageSize), {
        pagination: {
          page,
          pageSize,
          total: matching.length,
          totalPages: Math.max(1, Math.ceil(matching.length / pageSize)),
        },
      });
    }
    const saveMatch = /^\/outfits\/([^/]+)\/save$/.exec(path);
    if (method === 'POST' && saveMatch) {
      const id = decodeURIComponent(saveMatch[1] ?? '');
      const outfit = state.suggestions.outfits.find(o => o.id === id);
      if (!outfit) {
        return fail(
          404,
          'OUTFIT_NOT_FOUND',
          "Outfit doesn't exist or not owned.",
        );
      }
      const saved = { ...outfit, isSaved: true };
      state.suggestions.outfits = state.suggestions.outfits.map(o =>
        o.id === id ? saved : o,
      );
      return ok(saved);
    }
    const scheduled = routeSchedule(state, method, path, query, body);
    if (scheduled) return scheduled;
    const suggested = routeEventSuggestions(state, method, path, body);
    if (suggested) return suggested;
    if (method === 'POST' && path === '/calendar/events') {
      const input = body as Partial<CalendarEvent> & {
        title: string;
        startAt: string;
      };
      const created = calendarEvent({
        ...input,
        id: `evt_new_${state.nextId++}`,
      });
      state.events = [...state.events, created];
      return respond(201, { success: true, data: created });
    }
    const eventMatch = /^\/calendar\/events\/([^/]+)$/.exec(path);
    if (eventMatch) {
      const id = decodeURIComponent(eventMatch[1] ?? '');
      const event = state.events.find(e => e.id === id);
      if (!event) {
        return fail(404, 'CALENDAR_EVENT_NOT_FOUND', 'No such event.');
      }
      if (method === 'GET') return ok(event);
      if (event.source === 'GOOGLE') {
        return fail(409, 'CALENDAR_EVENT_READ_ONLY', 'Owned by Google.');
      }
      if (method === 'PATCH') {
        const changed = { ...event, ...(body as Partial<CalendarEvent>) };
        state.events = state.events.map(e => (e.id === id ? changed : e));
        return ok(changed);
      }
      if (method === 'DELETE') {
        state.events = state.events.filter(e => e.id !== id);
        // The API deletes an event's planned outfit with it.
        state.schedule = state.schedule.filter(e => e.calendarEventId !== id);
        return respond(204);
      }
    }
    if (method === 'POST' && path === '/outfits') {
      const { garmentIds, name } = body as {
        garmentIds: string[];
        name?: string;
      };
      const chosen = garmentIds.map(id => find(id));
      if (chosen.some(garment => !garment)) {
        return fail(404, 'GARMENT_NOT_FOUND', 'No such garment.');
      }
      if (chosen.some(garment => garment?.status !== 'READY')) {
        return fail(409, 'GARMENT_NOT_READY', 'A garment is not ready.');
      }
      const created: OutfitResponse = {
        id: `out_new_${state.nextId++}`,
        name: name ?? null,
        occasion: null,
        source: 'WARDROBE',
        matchScore: null,
        isSaved: true,
        isGenerated: false,
        previewUrl: null,
        createdAt: '2026-10-23T08:00:00.000Z',
        reasoning: null,
        modelVersion: null,
        items: garmentIds.map(id => ({
          id: `item_${id}`,
          category: find(id)?.category ?? 'TOP',
          catalogItemId: null,
          garment: {
            id,
            name: find(id)?.name ?? null,
            status: 'READY' as const,
            thumbnailUrl: null,
            processedImageUrl: null,
          },
        })),
      };
      state.suggestions.outfits = [...state.suggestions.outfits, created];
      return respond(201, { success: true, data: created });
    }
    const outfitMatch = /^\/outfits\/([^/]+)$/.exec(path);
    if (method === 'GET' && outfitMatch) {
      const id = decodeURIComponent(outfitMatch[1] ?? '');
      const found = state.suggestions.outfits.find(o => o.id === id);
      return found
        ? ok(found)
        : fail(404, 'OUTFIT_NOT_FOUND', "Outfit doesn't exist or not owned.");
    }
    if (method === 'DELETE' && outfitMatch) {
      const id = decodeURIComponent(outfitMatch[1] ?? '');
      if (!state.suggestions.outfits.some(o => o.id === id)) {
        return fail(
          404,
          'OUTFIT_NOT_FOUND',
          "Outfit doesn't exist or not owned.",
        );
      }
      state.suggestions.outfits = state.suggestions.outfits.filter(
        o => o.id !== id,
      );
      // ...and so does deleting an outfit.
      state.schedule = state.schedule.filter(e => e.outfit.id !== id);
      return respond(204);
    }
    const wearMatch = /^\/outfits\/([^/]+)\/wear$/.exec(path);
    if (method === 'POST' && wearMatch) {
      const id = decodeURIComponent(wearMatch[1] ?? '');
      if (!state.suggestions.outfits.some(o => o.id === id)) {
        return fail(
          404,
          'OUTFIT_NOT_FOUND',
          "Outfit doesn't exist or not owned.",
        );
      }
      // The garments in it are worn once more (which the closet insights count), unless this
      // outfit was already worn today: then the first entry is answered and nothing changes.
      const outfit = state.suggestions.outfits.find(o => o.id === id);
      const wear = wearOutfit(
        wornDays,
        state.garments,
        id,
        (outfit?.items ?? []).flatMap(item =>
          item.garment ? [item.garment.id] : [],
        ),
        Date.now(),
      );
      state.garments = wear.garments;
      return respond(wear.created ? 201 : 200, {
        success: true,
        data: {
          id: 'wear_1',
          outfitId: id,
          wornAt: '2026-10-23T08:00:00.000Z',
          rating: null,
          notes: null,
        },
      });
    }
    if (method === 'POST' && path === '/avatar/try-on') {
      const { outfitId, output } = body as { outfitId: string; output: string };
      if (!state.suggestions.outfits.some(o => o.id === outfitId)) {
        return fail(
          404,
          'OUTFIT_NOT_FOUND',
          "Outfit doesn't exist or not owned.",
        );
      }
      if (
        output === 'BOTH'
          ? state.tryOn.scene?.isRendered
          : state.tryOn.isRendered
      ) {
        return ok({
          avatarId: 'av_1',
          outfitId,
          previewUrl: TRY_ON_PREVIEW_URL,
          sceneUrl: output === 'BOTH' ? (state.tryOn.scene?.url ?? null) : null,
          thumbnailUrl: null,
          cached: true,
        });
      }
      return respond(202, {
        success: true,
        data: { jobId: TRY_ON_JOB_ID, status: 'QUEUED', estimatedSeconds: 30 },
      });
    }
    if (method === 'GET' && path === '/jobs') {
      const page = Number(query.get('page') ?? 1);
      const pageSize = Math.min(100, Number(query.get('pageSize') ?? 20));
      const jobs = state.activeJobs.filter(
        job => job.status === 'QUEUED' || job.status === 'PROCESSING',
      );
      return ok(jobs.slice((page - 1) * pageSize, page * pageSize), {
        pagination: {
          page,
          pageSize,
          total: jobs.length,
          totalPages: Math.ceil(jobs.length / pageSize),
        },
      });
    }
    const jobMatch = /^\/jobs\/([^/]+)$/.exec(path);
    if (method === 'GET' && jobMatch) {
      const id = decodeURIComponent(jobMatch[1] ?? '');
      if (id !== TRY_ON_JOB_ID) {
        return fail(404, 'JOB_NOT_FOUND', 'No such job.');
      }
      const job: JobResponse = {
        id,
        type: 'avatar:render-try-on',
        status: state.tryOn.job.status,
        progress: state.tryOn.job.status === 'COMPLETED' ? 100 : 0,
        entityId: 'out_smart',
        entityType: 'outfit',
        result: null,
        error: state.tryOn.job.error,
        queuedAt: '2026-10-23T08:00:00.000Z',
        startedAt: null,
        completedAt: null,
      };
      return ok(job);
    }
    if (method === 'GET' && path === '/calendar/events') {
      return ok(state.events, {
        pagination: {
          page: 1,
          pageSize: 100,
          total: state.events.length,
          totalPages: 1,
        },
      });
    }
    if (path === '/calendar/sync/google') {
      if (method === 'GET') {
        return ok({
          connected: state.google.connected,
          provider: state.google.connected ? 'GOOGLE' : null,
          lastSyncedAt: state.google.lastSyncedAt,
        });
      }
      if (method === 'POST') {
        if (!state.google.allowed) {
          return ok({
            status: 'AUTHORIZATION_REQUIRED',
            authorizationUrl: 'https://accounts.google.test/consent',
          });
        }
        state.google.connected = true;
        state.google.lastSyncedAt = '2026-10-22T10:30:00.000Z';
        return ok({
          status: 'SYNCED',
          imported: 2,
          updated: 1,
          removed: 0,
          lastSyncedAt: state.google.lastSyncedAt,
        });
      }
      if (method === 'DELETE') {
        state.google = { connected: false, allowed: false, lastSyncedAt: null };
        return respond(204);
      }
    }
    const plannedMatch = /^\/calendar\/events\/([^/]+)\/outfits$/.exec(path);
    if (method === 'GET' && plannedMatch) {
      const id = decodeURIComponent(plannedMatch[1] ?? '');
      if (!state.events.some(event => event.id === id)) {
        return fail(404, 'CALENDAR_EVENT_NOT_FOUND', 'No such event.');
      }
      const rows = state.schedule
        .filter(entry => entry.calendarEventId === id)
        .map(({ calendarEventId: _event, ...row }) => row);
      return ok(rows, {
        pagination: {
          page: 1,
          pageSize: 100,
          total: rows.length,
          totalPages: 1,
        },
      });
    }
    const analysed = routeAnalysis(state, method, path);
    if (analysed) return analysed;
    if (method === 'GET' && path === '/wardrobe/stats') {
      const byCategory: Record<string, number> = {};
      for (const g of state.garments) {
        const key = g.category ?? 'UNCATEGORIZED';
        byCategory[key] = (byCategory[key] ?? 0) + 1;
      }
      return ok({
        totalCount: state.garments.length,
        byCategory,
        mostWorn: [],
      });
    }
    if (method === 'GET' && path === '/wardrobe/garments') {
      return listGarments(state, query);
    }
    if (method === 'POST' && path === '/wardrobe/garments') {
      const form = body as { get(name: string): unknown };
      if (!form.get('image'))
        return fail(400, 'VALIDATION_ERROR', 'image file is required');
      const garment: Garment = {
        id: `gar_new_${state.nextId++}`,
        name: (form.get('name') as string | null) ?? null,
        category: (form.get('category') as Garment['category']) ?? null,
        style: (form.get('style') as Garment['style']) ?? null,
        primaryColor: null,
        processedImageUrl: null,
        thumbnailUrl: null,
        wearCount: 0,
        lastWornAt: null,
        isFavorite: false,
        status: 'PROCESSING',
      };
      state.garments = [garment, ...state.garments];
      return respond(202, { success: true, data: garment });
    }
    const match = /^\/wardrobe\/garments\/([^/]+)$/.exec(path);
    if (match) {
      const id = decodeURIComponent(match[1] ?? '');
      const garment = find(id);
      if (!garment)
        return fail(
          404,
          'GARMENT_NOT_FOUND',
          "Garment doesn't exist or not owned.",
        );
      if (method === 'GET') return ok(garment);
      if (method === 'PATCH') {
        const input = updateGarmentSchema.safeParse(body);
        if (!input.success) return fail(400, 'VALIDATION_ERROR');
        // GarmentResponse has no season: the API stores it beside the garment, and so does the fake.
        const { season, ...fields } = input.data;
        if (season) state.seasons.set(id, season);
        const updated = { ...garment, ...fields };
        state.garments = state.garments.map(g => (g.id === id ? updated : g));
        return ok(updated);
      }
      if (method === 'DELETE') {
        state.garments = state.garments.filter(g => g.id !== id);
        return respond(204);
      }
    }
    throw new Error(`Fake backend has no route for ${method} ${path}`);
  }

  fetchMock.mockImplementation(async (url, init) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/api\/v1/, '');
    const method = init.method ?? 'GET';
    const body =
      typeof init.body === 'string'
        ? (JSON.parse(init.body) as unknown)
        : init.body;
    requests.push({
      method,
      path,
      query: parsed.searchParams,
      body,
      headers: (init.headers ?? {}) as Record<string, string>,
    });

    const key = `${method} ${path}`;
    const held = holds.get(key);
    if (held) {
      holds.delete(key);
      await held;
    }
    const planned = failures.get(key);
    if (planned) {
      if (planned.times <= 1) failures.delete(key);
      else planned.times -= 1;
      if (planned.failure === 'hang') {
        // Never answers, but gives up when the caller cancels — as a real request would.
        return new Promise<FakeResponse>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('Aborted')),
          );
        });
      }
      if (planned.failure === 'network')
        throw new TypeError('Network request failed');
      return planned.failure;
    }
    return route(method, path, parsed.searchParams, body);
  });

  return {
    state,
    /** Requests made so far, optionally only those to `method path`. */
    requests(method?: string, path?: string): RecordedRequest[] {
      return requests.filter(
        r => (!method || r.method === method) && (!path || r.path === path),
      );
    },
    /** Make the next `times` calls to `METHOD /path` fail (or stall) instead of answering. */
    fail(key: string, failure: Failure, times = 1): void {
      failures.set(key, { failure, times });
    },
    /**
     * Makes the next call to `METHOD /path` wait, then answer normally once the returned
     * function is called: a request that is in flight while the test does something else.
     */
    hold(key: string): () => void {
      let release: () => void = () => undefined;
      holds.set(
        key,
        new Promise<void>(resolve => {
          release = resolve;
        }),
      );
      return release;
    },
  };
}

export type FakeBackend = ReturnType<typeof fakeBackend>;
