import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { cleanupOpenApiDoc, ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { TransformInterceptor } from '../../../common/interceptors/transform.interceptor';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { CalendarController } from '../calendar.controller';
import { CalendarService } from '../calendar.service';
import {
  CalendarEventNotFoundException,
  CalendarEventReadOnlyException,
  CalendarSyncFailedException,
} from '../exceptions/calendar.exceptions';
import { GoogleCalendarCallbackController } from '../google-calendar-callback.controller';
import { GoogleCalendarSyncService } from '../google-calendar-sync.service';

/** Stands in for the real JWT strategy: `Bearer <userId>` authenticates as that user. */
class FakeJwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const [scheme, userId] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !userId) throw new UnauthorizedException();
    req.user = { id: userId, role: 'CONSUMER' };
    return true;
  }
}

const ROW = {
  id: 'evt_1',
  userId: 'usr_1',
  title: 'Wedding',
  description: null,
  startAt: new Date('2026-11-08T04:30:00Z'),
  endAt: null,
  isAllDay: false,
  location: 'Colombo',
  latitude: null,
  longitude: null,
  isIndoor: null,
  occasion: 'WEDDING',
  dressCode: 'Formal',
  googleEventId: null,
  timezone: 'Asia/Colombo',
  createdAt: new Date('2026-07-01T00:00:00Z'),
  updatedAt: new Date('2026-07-01T00:00:00Z'),
};
const META = { page: 1, pageSize: 20, total: 1, totalPages: 1 };

// HTTP-layer test: real routing, validation pipe, response envelope and exception filter over
// faked services. Needs no database, so it runs anywhere (unlike test/calendar.e2e-spec.ts).
describe('Calendar HTTP layer', () => {
  let app: INestApplication;
  const calendar = {
    listEvents: vi.fn(),
    getEvent: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    listEventOutfits: vi.fn(),
  };
  const googleSync = {
    getStatus: vi.fn(),
    syncOrAuthorize: vi.fn(),
    completeAuthorization: vi.fn(),
    disconnect: vi.fn(),
  };
  const storage = { getSignedUrl: vi.fn(async (key: string) => `https://signed.test/${key}`) };

  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CalendarController, GoogleCalendarCallbackController],
      providers: [
        { provide: CalendarService, useValue: calendar },
        { provide: GoogleCalendarSyncService, useValue: googleSync },
        { provide: StorageService, useValue: storage },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwtGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('OpenAPI', () => {
    it('documents every calendar route (the refined Zod DTOs must not break Swagger at boot)', () => {
      const doc = cleanupOpenApiDoc(
        SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('test').build()),
      );
      expect(Object.keys(doc.paths).sort()).toEqual([
        '/api/v1/calendar/events',
        '/api/v1/calendar/events/{id}',
        '/api/v1/calendar/events/{id}/outfits',
        '/api/v1/calendar/sync/google',
        '/api/v1/calendar/sync/google/callback',
      ]);
      const createBody = doc.paths['/api/v1/calendar/events']?.post?.requestBody;
      expect(JSON.stringify(createBody)).toContain('schema');
    });
  });

  describe('authentication', () => {
    it.each([
      ['get', '/api/v1/calendar/events'],
      ['post', '/api/v1/calendar/events'],
      ['get', '/api/v1/calendar/events/evt_1'],
      ['patch', '/api/v1/calendar/events/evt_1'],
      ['delete', '/api/v1/calendar/events/evt_1'],
      ['get', '/api/v1/calendar/events/evt_1/outfits'],
      ['get', '/api/v1/calendar/sync/google'],
      ['post', '/api/v1/calendar/sync/google'],
      ['delete', '/api/v1/calendar/sync/google'],
    ] as const)('%s %s requires a bearer token', async (method, path) => {
      const res = await http()[method](path).expect(401);
      expect(res.body.success).toBe(false);
      expect(calendar.listEvents).not.toHaveBeenCalled();
      expect(googleSync.syncOrAuthorize).not.toHaveBeenCalled();
    });
  });

  describe('GET /calendar/events', () => {
    it('returns the paginated envelope and never leaks userId or googleEventId', async () => {
      calendar.listEvents.mockResolvedValue({ items: [ROW], meta: META });

      const res = await http()
        .get('/api/v1/calendar/events?from=2026-11-01&to=2026-11-30&timezone=Asia/Colombo')
        .set(auth)
        .expect(200);

      expect(res.body).toEqual({
        success: true,
        data: [
          {
            id: 'evt_1',
            title: 'Wedding',
            description: null,
            startAt: '2026-11-08T04:30:00.000Z',
            endAt: null,
            isAllDay: false,
            location: 'Colombo',
            latitude: null,
            longitude: null,
            isIndoor: null,
            occasion: 'WEDDING',
            dressCode: 'Formal',
            timezone: 'Asia/Colombo',
            source: 'APP',
            createdAt: '2026-07-01T00:00:00.000Z',
            updatedAt: '2026-07-01T00:00:00.000Z',
          },
        ],
        meta: { pagination: META },
      });
      expect(calendar.listEvents).toHaveBeenCalledWith('usr_1', {
        from: '2026-11-01',
        to: '2026-11-30',
        timezone: 'Asia/Colombo',
        page: 1,
        pageSize: 20,
      });
    });

    it('marks Google-synced events with source GOOGLE', async () => {
      calendar.listEvents.mockResolvedValue({
        items: [{ ...ROW, googleEventId: 'g_1' }],
        meta: META,
      });
      const res = await http().get('/api/v1/calendar/events').set(auth).expect(200);
      expect(res.body.data[0].source).toBe('GOOGLE');
      expect(res.body.data[0]).not.toHaveProperty('googleEventId');
    });

    it.each([
      'from=07-07-2026',
      'from=2026-07-31&to=2026-07-01',
      'pageSize=500',
      'timezone=Not/AZone',
    ])('rejects ?%s with 400 before reaching the service', async (qs) => {
      const res = await http().get(`/api/v1/calendar/events?${qs}`).set(auth).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(calendar.listEvents).not.toHaveBeenCalled();
    });
  });

  describe('POST /calendar/events', () => {
    it('creates an event for the caller and returns 201', async () => {
      calendar.createEvent.mockResolvedValue(ROW);
      const body = { title: 'Wedding', startAt: '2026-11-08T10:00:00+05:30', occasion: 'WEDDING' };

      const res = await http().post('/api/v1/calendar/events').set(auth).send(body).expect(201);

      expect(res.body.data.id).toBe('evt_1');
      expect(calendar.createEvent).toHaveBeenCalledWith('usr_1', body);
    });

    it.each([
      ['a missing title', { startAt: '2026-11-08T10:00:00Z' }],
      ['a missing startAt', { title: 'x' }],
      [
        'an end before the start',
        { title: 'x', startAt: '2026-11-08T10:00:00Z', endAt: '2026-11-08T09:00:00Z' },
      ],
      ['an unknown occasion', { title: 'x', startAt: '2026-11-08T10:00:00Z', occasion: 'BRUNCH' }],
      [
        'a latitude with no longitude',
        { title: 'x', startAt: '2026-11-08T10:00:00Z', latitude: 6.9 },
      ],
    ])('rejects %s with 400', async (_label, body) => {
      const res = await http().post('/api/v1/calendar/events').set(auth).send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(calendar.createEvent).not.toHaveBeenCalled();
    });
  });

  describe('events/:id', () => {
    it('GET maps a missing or foreign event to 404 CALENDAR_EVENT_NOT_FOUND', async () => {
      calendar.getEvent.mockRejectedValue(new CalendarEventNotFoundException());
      const res = await http().get('/api/v1/calendar/events/evt_x').set(auth).expect(404);
      expect(res.body.error.code).toBe('CALENDAR_EVENT_NOT_FOUND');
    });

    it('PATCH passes a partial body through', async () => {
      calendar.updateEvent.mockResolvedValue({ ...ROW, dressCode: 'Black tie' });
      const res = await http()
        .patch('/api/v1/calendar/events/evt_1')
        .set(auth)
        .send({ dressCode: 'Black tie' })
        .expect(200);
      expect(res.body.data.dressCode).toBe('Black tie');
      expect(calendar.updateEvent).toHaveBeenCalledWith('usr_1', 'evt_1', {
        dressCode: 'Black tie',
      });
    });

    it('PATCH maps a Google-owned field change to 409 CALENDAR_EVENT_READ_ONLY', async () => {
      calendar.updateEvent.mockRejectedValue(new CalendarEventReadOnlyException());
      const res = await http()
        .patch('/api/v1/calendar/events/evt_1')
        .set(auth)
        .send({ title: 'Renamed' })
        .expect(409);
      expect(res.body.error.code).toBe('CALENDAR_EVENT_READ_ONLY');
    });

    it('DELETE returns 204 with no body', async () => {
      calendar.deleteEvent.mockResolvedValue(undefined);
      const res = await http().delete('/api/v1/calendar/events/evt_1').set(auth).expect(204);
      expect(res.text).toBe('');
      expect(calendar.deleteEvent).toHaveBeenCalledWith('usr_1', 'evt_1');
    });
  });

  describe('GET /calendar/events/:id/outfits', () => {
    it('returns planned outfits with a signed preview URL instead of the R2 key', async () => {
      calendar.listEventOutfits.mockResolvedValue({
        items: [
          {
            id: 'sch_1',
            date: new Date('2026-11-08T00:00:00Z'),
            notes: 'Company dinner',
            outfit: {
              id: 'out_1',
              name: 'Navy suit',
              occasion: 'FORMAL_EVENT',
              matchScore: 91.5,
              previewKey: 'users/usr_1/outfits/out_1/preview.webp',
            },
          },
        ],
        meta: META,
      });

      const res = await http().get('/api/v1/calendar/events/evt_1/outfits').set(auth).expect(200);

      expect(res.body.data).toEqual([
        {
          scheduleId: 'sch_1',
          date: '2026-11-08',
          notes: 'Company dinner',
          outfit: {
            id: 'out_1',
            name: 'Navy suit',
            occasion: 'FORMAL_EVENT',
            matchScore: 91.5,
            previewUrl: 'https://signed.test/users/usr_1/outfits/out_1/preview.webp',
          },
        },
      ]);
      expect(JSON.stringify(res.body)).not.toContain('previewKey');
      expect(res.body.meta.pagination).toEqual(META);
    });
  });

  describe('Google sync', () => {
    it('GET status returns the connection state', async () => {
      googleSync.getStatus.mockResolvedValue({
        connected: false,
        provider: null,
        lastSyncedAt: null,
      });
      const res = await http().get('/api/v1/calendar/sync/google').set(auth).expect(200);
      expect(res.body.data).toEqual({ connected: false, provider: null, lastSyncedAt: null });
    });

    it('POST returns 200 with the consent URL when not connected', async () => {
      googleSync.syncOrAuthorize.mockResolvedValue({
        status: 'AUTHORIZATION_REQUIRED',
        authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=s',
      });
      const res = await http().post('/api/v1/calendar/sync/google').set(auth).expect(200);
      expect(res.body.data.status).toBe('AUTHORIZATION_REQUIRED');
      expect(googleSync.syncOrAuthorize).toHaveBeenCalledWith('usr_1');
    });

    it('POST maps a Google outage to 502 CALENDAR_SYNC_FAILED', async () => {
      googleSync.syncOrAuthorize.mockRejectedValue(new CalendarSyncFailedException());
      const res = await http().post('/api/v1/calendar/sync/google').set(auth).expect(502);
      expect(res.body.error.code).toBe('CALENDAR_SYNC_FAILED');
    });

    it('DELETE disconnects and returns 204', async () => {
      googleSync.disconnect.mockResolvedValue(undefined);
      await http().delete('/api/v1/calendar/sync/google').set(auth).expect(204);
      expect(googleSync.disconnect).toHaveBeenCalledWith('usr_1');
    });
  });

  describe('GET /calendar/sync/google/callback', () => {
    it('is reachable WITHOUT a bearer token and redirects to the URL the service returns', async () => {
      googleSync.completeAuthorization.mockResolvedValue(
        'serendeva://calendar/google?status=connected',
      );

      const res = await http()
        .get('/api/v1/calendar/sync/google/callback?code=auth-code&state=signed&scope=x&authuser=0')
        .expect(302);

      expect(res.headers.location).toBe('serendeva://calendar/google?status=connected');
      // Google's extra params (scope, authuser, ...) are dropped, not rejected.
      expect(googleSync.completeAuthorization).toHaveBeenCalledWith({
        code: 'auth-code',
        state: 'signed',
      });
    });

    it('forwards a consent-screen error to the service rather than failing', async () => {
      googleSync.completeAuthorization.mockResolvedValue(
        'serendeva://calendar/google?status=error&reason=access_denied',
      );
      const res = await http()
        .get('/api/v1/calendar/sync/google/callback?error=access_denied&state=signed')
        .expect(302);
      expect(res.headers.location).toContain('reason=access_denied');
    });
  });
});
