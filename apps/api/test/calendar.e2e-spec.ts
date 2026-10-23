import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

const DOMAIN = '@e2e-calendar.test';

/** Several registrations per suite would trip the real 5/min auth throttle; only its store is swapped. */
const unthrottled = {
  increment: async () => ({
    totalHits: 1,
    timeToExpire: 60,
    isBlocked: false,
    timeToBlockExpire: 0,
  }),
};

async function bootApp(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ThrottlerStorage)
    .useValue(unthrottled)
    .compile();
  const app = moduleRef.createNestApplication({ rawBody: true });
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
  await app.init();
  return { app, prisma: moduleRef.get(PrismaService) };
}

/** A registered user, with requests to /api/v1 already carrying their bearer token. */
async function signUp(app: INestApplication, name: string) {
  const server = app.getHttpServer();
  const res = await request(server)
    .post('/api/v1/auth/register')
    .send({ email: `${name}${DOMAIN}`, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
    .expect(201);
  const auth = { Authorization: `Bearer ${res.body.data.accessToken as string}` };
  return {
    userId: res.body.data.user.id as string,
    get: (path: string) => request(server).get(`/api/v1${path}`).set(auth),
    post: (path: string, body: object = {}) =>
      request(server).post(`/api/v1${path}`).set(auth).send(body),
    patch: (path: string, body: object) =>
      request(server).patch(`/api/v1${path}`).set(auth).send(body),
    delete: (path: string) => request(server).delete(`/api/v1${path}`).set(auth),
  };
}

type User = Awaited<ReturnType<typeof signUp>>;

async function createEvent(user: User, body: object): Promise<string> {
  const res = await user.post('/calendar/events', body).expect(201);
  return res.body.data.id as string;
}

async function cleanUp(prisma: PrismaService): Promise<void> {
  const where = { user: { email: { contains: DOMAIN } } };
  await prisma.outfitSchedule.deleteMany({ where });
  await prisma.outfit.deleteMany({ where });
  await prisma.calendarEvent.deleteMany({ where });
  await prisma.calendarConnection.deleteMany({ where });
  await prisma.refreshToken.deleteMany({ where });
  await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Calendar (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    // Google not configured: the calendar must still work, and the Google routes must say so.
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '');
    vi.stubEnv('GOOGLE_CALENDAR_REDIRECT_URI', '');
    ({ app, prisma } = await bootApp());
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  afterEach(async () => {
    await cleanUp(prisma);
  });

  it('creates, reads, updates, lists and deletes an event in the database', async () => {
    const user = await signUp(app, 'crud');

    const created = await user
      .post('/calendar/events', {
        title: 'Company dinner',
        startAt: '2026-11-08T19:00:00+05:30',
        endAt: '2026-11-08T22:00:00+05:30',
        occasion: 'FORMAL_EVENT',
        timezone: 'Asia/Colombo',
      })
      .expect(201);
    const id = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      title: 'Company dinner',
      startAt: '2026-11-08T13:30:00.000Z',
      endAt: '2026-11-08T16:30:00.000Z',
      isAllDay: false,
      source: 'APP',
    });
    expect(created.body.data).not.toHaveProperty('userId');

    await user.get(`/calendar/events/${id}`).expect(200);

    const updated = await user
      .patch(`/calendar/events/${id}`, { dressCode: 'Black tie', location: 'Colombo' })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      dressCode: 'Black tie',
      location: 'Colombo',
      title: 'Company dinner',
    });

    const list = await user
      .get('/calendar/events?from=2026-11-01&to=2026-11-30&timezone=Asia/Colombo')
      .expect(200);
    expect(list.body.data.map((e: { id: string }) => e.id)).toEqual([id]);
    expect(list.body.meta.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });

    await user.delete(`/calendar/events/${id}`).expect(204);
    const gone = await user.get(`/calendar/events/${id}`).expect(404);
    expect(gone.body.error.code).toBe('CALENDAR_EVENT_NOT_FOUND');
  });

  it('reads from/to as whole days in the given timezone, including events already running', async () => {
    const user = await signUp(app, 'window');

    await createEvent(user, { title: 'Late on the 7th', startAt: '2026-11-07T23:30:00+05:30' }); // 18:00Z on the 7th
    await createEvent(user, { title: 'Morning of the 8th', startAt: '2026-11-08T08:00:00+05:30' });
    await createEvent(user, {
      title: 'Retreat', // spans the 8th
      startAt: '2026-11-06T09:00:00+05:30',
      endAt: '2026-11-09T17:00:00+05:30',
    });
    await createEvent(user, { title: 'On the 9th', startAt: '2026-11-09T00:30:00+05:30' }); // 19:00Z on the 8th, still the 9th locally

    const res = await user
      .get('/calendar/events?from=2026-11-08&to=2026-11-08&timezone=Asia/Colombo')
      .expect(200);

    expect(res.body.data.map((e: { title: string }) => e.title)).toEqual([
      'Retreat',
      'Morning of the 8th',
    ]);
  });

  it('pages a long list in start order', async () => {
    const user = await signUp(app, 'paging');
    for (let day = 10; day <= 14; day++) {
      await createEvent(user, { title: `Day ${day}`, startAt: `2026-12-${day}T10:00:00Z` });
    }

    const page2 = await user
      .get('/calendar/events?from=2026-12-01&to=2026-12-31&page=2&pageSize=2')
      .expect(200);

    expect(page2.body.data.map((e: { title: string }) => e.title)).toEqual(['Day 12', 'Day 13']);
    expect(page2.body.meta.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
  });

  it('validates input before it reaches the database', async () => {
    const user = await signUp(app, 'validation');

    const reversed = await user
      .post('/calendar/events', {
        title: 'x',
        startAt: '2026-11-08T10:00:00Z',
        endAt: '2026-11-08T09:00:00Z',
      })
      .expect(400);
    expect(reversed.body.error.code).toBe('VALIDATION_ERROR');

    await user.get('/calendar/events?timezone=Not/AZone').expect(400);

    // A one-sided PATCH is re-checked against the stored row.
    const id = await createEvent(user, {
      title: 'x',
      startAt: '2026-11-08T10:00:00Z',
      endAt: '2026-11-08T12:00:00Z',
    });
    await user.patch(`/calendar/events/${id}`, { startAt: '2026-11-08T13:00:00Z' }).expect(400);
    expect(
      await prisma.calendarEvent.count({ where: { startAt: new Date('2026-11-08T13:00:00Z') } }),
    ).toBe(0);
  });

  it("keeps each user's events private (another user's event is a 404, and stays untouched)", async () => {
    const owner = await signUp(app, 'owner');
    const intruder = await signUp(app, 'intruder');
    const id = await createEvent(owner, { title: 'Mine', startAt: '2026-11-08T10:00:00Z' });

    await intruder.get(`/calendar/events/${id}`).expect(404);
    await intruder.patch(`/calendar/events/${id}`, { title: 'Hijacked' }).expect(404);
    await intruder.delete(`/calendar/events/${id}`).expect(404);
    const list = await intruder.get('/calendar/events?from=2026-11-01').expect(200);
    expect(list.body.data).toEqual([]);

    expect(await prisma.calendarEvent.findUnique({ where: { id } })).toMatchObject({
      title: 'Mine',
    });
  });

  it('lets only outfit context change on a Google-synced event, and refuses to delete it', async () => {
    const user = await signUp(app, 'google-owned');
    const synced = await prisma.calendarEvent.create({
      data: {
        userId: user.userId,
        title: 'From Google',
        startAt: new Date('2026-11-08T10:00:00Z'),
        googleEventId: 'g_1',
      },
    });

    const listed = await user.get('/calendar/events?from=2026-11-01').expect(200);
    expect(listed.body.data[0]).toMatchObject({ title: 'From Google', source: 'GOOGLE' });
    expect(listed.body.data[0]).not.toHaveProperty('googleEventId');

    const renamed = await user
      .patch(`/calendar/events/${synced.id}`, { title: 'Renamed' })
      .expect(409);
    expect(renamed.body.error.code).toBe('CALENDAR_EVENT_READ_ONLY');

    await user
      .patch(`/calendar/events/${synced.id}`, { dressCode: 'Formal', occasion: 'WEDDING' })
      .expect(200);
    await user.delete(`/calendar/events/${synced.id}`).expect(409);

    expect(await prisma.calendarEvent.findUnique({ where: { id: synced.id } })).toMatchObject({
      title: 'From Google',
      dressCode: 'Formal',
      occasion: 'WEDDING',
    });
  });

  it('lists the outfits planned for an event', async () => {
    const user = await signUp(app, 'outfits');
    const eventId = await createEvent(user, { title: 'Wedding', startAt: '2026-11-08T10:00:00Z' });

    const empty = await user.get(`/calendar/events/${eventId}/outfits`).expect(200);
    expect(empty.body.data).toEqual([]);

    const outfit = await prisma.outfit.create({
      data: { userId: user.userId, name: 'Navy suit', occasion: 'WEDDING' },
    });
    await prisma.outfitSchedule.create({
      data: {
        userId: user.userId,
        outfitId: outfit.id,
        calendarEventId: eventId,
        date: new Date('2026-11-08'),
        notes: 'Ceremony',
      },
    });

    const planned = await user.get(`/calendar/events/${eventId}/outfits`).expect(200);
    expect(planned.body.data).toEqual([
      {
        scheduleId: expect.any(String),
        date: '2026-11-08',
        notes: 'Ceremony',
        outfit: {
          id: outfit.id,
          name: 'Navy suit',
          occasion: 'WEDDING',
          matchScore: null,
          previewUrl: null,
        },
      },
    ]);
  });

  it("removes an event's planned outfit with the event, and leaves the day's own plan alone", async () => {
    const user = await signUp(app, 'unlink');
    const eventId = await createEvent(user, { title: 'Party', startAt: '2026-11-08T20:00:00Z' });
    const outfit = await prisma.outfit.create({
      data: { userId: user.userId, name: 'Party look' },
    });
    // The day's general plan is already taken, so unlinking the event's plan would clash with it.
    const general = await prisma.outfitSchedule.create({
      data: { userId: user.userId, outfitId: outfit.id, date: new Date('2026-11-08') },
    });
    const forEvent = await prisma.outfitSchedule.create({
      data: {
        userId: user.userId,
        outfitId: outfit.id,
        calendarEventId: eventId,
        date: new Date('2026-11-08'),
      },
    });

    await user.delete(`/calendar/events/${eventId}`).expect(204);

    expect(await prisma.outfitSchedule.findUnique({ where: { id: forEvent.id } })).toBeNull();
    expect(await prisma.outfitSchedule.findUnique({ where: { id: general.id } })).not.toBeNull();
    expect(await prisma.outfit.findUnique({ where: { id: outfit.id } })).not.toBeNull();
  });

  it('works without Google configured: reports not connected and answers 503 to a sync', async () => {
    const user = await signUp(app, 'no-google');

    const status = await user.get('/calendar/sync/google').expect(200);
    expect(status.body.data).toEqual({ connected: false, provider: null, lastSyncedAt: null });

    const sync = await user.post('/calendar/sync/google').expect(503);
    expect(sync.body.success).toBe(false);
  });

  it('rejects every calendar route without a bearer token', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/v1/calendar/events').expect(401);
    await request(server)
      .post('/api/v1/calendar/events')
      .send({ title: 'x', startAt: '2026-11-08T10:00:00Z' })
      .expect(401);
    await request(server).post('/api/v1/calendar/sync/google').expect(401);
  });
});

describe('Calendar Google consent (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'e2e-client-id');
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'e2e-client-secret');
    vi.stubEnv(
      'GOOGLE_CALENDAR_REDIRECT_URI',
      'http://localhost:3001/api/v1/calendar/sync/google/callback',
    );
    vi.stubEnv('GOOGLE_CALENDAR_RETURN_URL', 'serendeva://calendar/google');
    vi.stubEnv('FIELD_ENCRYPTION_KEY', 'ab'.repeat(32));
    ({ app, prisma } = await bootApp());
  });

  afterAll(async () => {
    await cleanUp(prisma);
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('hands a not-yet-connected user the consent URL, with a signed state', async () => {
    const user = await signUp(app, 'consent');

    const res = await user.post('/calendar/sync/google').expect(200);

    expect(res.body.data.status).toBe('AUTHORIZATION_REQUIRED');
    const url = new URL(res.body.data.authorizationUrl as string);
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('e2e-client-id');
    expect(url.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/calendar.events.readonly',
    );
    expect(url.searchParams.get('state')).toMatch(/^[\w-]+\.[\w-]+$/);
  });

  it('sends a forged callback back to the app as an error, without contacting Google', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/calendar/sync/google/callback?code=stolen&state=forged.signature')
      .expect(302);

    expect(res.headers.location).toBe(
      'serendeva://calendar/google?status=error&reason=invalid_state',
    );
    expect(
      await prisma.calendarConnection.count({ where: { user: { email: { contains: DOMAIN } } } }),
    ).toBe(0);
  });
});
