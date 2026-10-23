import { S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { MAX_FUTURE_SCHEDULE_ENTRIES } from '@serendeva/types';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-schedule.test';

/** Several registrations per suite would trip the real 5/min auth throttle; only its store is swapped. */
const unthrottled = {
  increment: async () => ({
    totalHits: 1,
    timeToExpire: 60,
    isBlocked: false,
    timeToBlockExpire: 0,
  }),
};

/** `YYYY-MM-DD`, `days` after 2026-11-01. */
function day(days: number): string {
  return new Date(Date.UTC(2026, 10, 1 + days)).toISOString().slice(0, 10);
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Schedule (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Deleting an outfit sweeps its storage folder; nothing is stored here, so the sweep finds nothing.
      .overrideProvider(S3_CLIENT)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService): S3Client => {
          const client = new S3Client({
            region: 'auto',
            endpoint: config.get<string>('storage.endpoint'),
            credentials: {
              accessKeyId: config.get<string>('storage.accessKeyId') ?? '',
              secretAccessKey: config.get<string>('storage.secretAccessKey') ?? '',
            },
            forcePathStyle: true,
          });
          client.send = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          })) as unknown as typeof client.send;
          return client;
        },
      })
      .overrideProvider(ThrottlerStorage)
      .useValue(unthrottled)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterEach(async () => {
    const where = { user: { email: { contains: DOMAIN } } };
    await prisma.outfitSchedule.deleteMany({ where });
    await prisma.outfit.deleteMany({ where });
    await prisma.calendarEvent.deleteMany({ where });
    await prisma.refreshToken.deleteMany({ where });
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  async function signUp(): Promise<{
    id: string;
    get: (path: string) => request.Test;
    post: (path: string, body?: object) => request.Test;
    delete: (path: string) => request.Test;
  }> {
    const server = app.getHttpServer();
    const res = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: `u${Date.now()}-${++seq}${DOMAIN}`,
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);
    const auth = { Authorization: `Bearer ${res.body.data.accessToken as string}` };
    return {
      id: res.body.data.user.id as string,
      get: (path) => request(server).get(`/api/v1${path}`).set(auth),
      post: (path, body = {}) => request(server).post(`/api/v1${path}`).set(auth).send(body),
      delete: (path) => request(server).delete(`/api/v1${path}`).set(auth),
    };
  }
  type User = Awaited<ReturnType<typeof signUp>>;

  async function makeOutfit(user: User, name = 'Look', previewKey: string | null = null) {
    return prisma.outfit.create({
      data: { userId: user.id, name, occasion: 'PARTY', previewKey },
      select: { id: true },
    });
  }

  async function makeEvent(user: User, body: object): Promise<string> {
    const res = await user.post('/calendar/events', { title: 'Event', ...body }).expect(201);
    return res.body.data.id as string;
  }

  const plan = (user: User, body: object): request.Test => user.post('/schedule', body);
  const count = (user: User): Promise<number> =>
    prisma.outfitSchedule.count({ where: { userId: user.id } });

  it('rejects unauthenticated calls', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/api/v1/schedule')
      .send({ outfitId: 'x', date: day(0) })
      .expect(401);
    await http.get(`/api/v1/schedule?from=${day(0)}&to=${day(1)}`).expect(401);
    await http.delete('/api/v1/schedule/x').expect(401);
  });

  describe('POST /schedule', () => {
    it('plans a general outfit for a day and shapes it like the event-outfit rows', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user, 'Brunch look', 'users/u/outfits/o/preview.webp');

      const res = await plan(user, { outfitId: outfit.id, date: day(2), notes: 'Brunch' }).expect(
        201,
      );

      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        date: day(2),
        notes: 'Brunch',
        calendarEventId: null,
        outfit: { id: outfit.id, name: 'Brunch look', occasion: 'PARTY', matchScore: null },
      });
      expect(res.body.data.outfit.previewUrl).toMatch(/^https?:\/\//);
      // Keys-not-URLs: the stored key is turned into a signed URL, never returned; nor is the owner.
      expect(JSON.stringify(res.body)).not.toContain('previewKey');
      expect(res.body.data).not.toHaveProperty('userId');
      const row = await prisma.outfitSchedule.findUniqueOrThrow({
        where: { id: res.body.data.scheduleId },
      });
      expect(row).toMatchObject({ userId: user.id, outfitId: outfit.id, calendarEventId: null });
      expect(row.date.toISOString()).toBe(`${day(2)}T00:00:00.000Z`);
    });

    it("plans an event's outfit, and the event's own list shows the same entry", async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);
      const eventId = await makeEvent(user, { startAt: `${day(3)}T19:00:00Z`, timezone: 'UTC' });

      const created = await plan(user, {
        outfitId: outfit.id,
        date: day(3),
        calendarEventId: eventId,
      }).expect(201);
      expect(created.body.data.calendarEventId).toBe(eventId);

      const forEvent = await user.get(`/calendar/events/${eventId}/outfits`).expect(200);
      expect(forEvent.body.data).toHaveLength(1);
      expect(forEvent.body.data[0]).toMatchObject({
        scheduleId: created.body.data.scheduleId,
        date: day(3),
      });
    });

    it('lets a general outfit and an event outfit share a day', async () => {
      const user = await signUp();
      const [a, b] = [await makeOutfit(user, 'A'), await makeOutfit(user, 'B')];
      const eventId = await makeEvent(user, { startAt: `${day(4)}T19:00:00Z`, timezone: 'UTC' });

      await plan(user, { outfitId: a.id, date: day(4) }).expect(201);
      await plan(user, { outfitId: b.id, date: day(4), calendarEventId: eventId }).expect(201);
      expect(await count(user)).toBe(2);
    });

    it('allows the same outfit on different days', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);
      await plan(user, { outfitId: outfit.id, date: day(5) }).expect(201);
      await plan(user, { outfitId: outfit.id, date: day(6) }).expect(201);
      expect(await count(user)).toBe(2);
    });

    it('answers the existing entry (200) when the same outfit is planned for the same slot again', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);

      const first = await plan(user, { outfitId: outfit.id, date: day(5), notes: 'first' }).expect(
        201,
      );
      const again = await plan(user, { outfitId: outfit.id, date: day(5), notes: 'second' }).expect(
        200,
      );

      expect(again.body.data).toEqual(first.body.data);
      expect(again.body.data.notes).toBe('first');
      expect(await count(user)).toBe(1);
    });

    it('refuses a different outfit for a taken day with 409 SCHEDULE_SLOT_TAKEN, and changes nothing', async () => {
      const user = await signUp();
      const [a, b] = [await makeOutfit(user, 'A'), await makeOutfit(user, 'B')];
      const first = await plan(user, { outfitId: a.id, date: day(5) }).expect(201);

      const res = await plan(user, { outfitId: b.id, date: day(5) }).expect(409);

      expect(res.body.error).toMatchObject({
        code: 'SCHEDULE_SLOT_TAKEN',
        path: '/api/v1/schedule',
      });
      const rows = await prisma.outfitSchedule.findMany({ where: { userId: user.id } });
      expect(rows.map((r) => [r.id, r.outfitId])).toEqual([[first.body.data.scheduleId, a.id]]);
    });

    it("holds one outfit per event, and does not drop a new day of the same event's outfit", async () => {
      const user = await signUp();
      const [a, b] = [await makeOutfit(user, 'A'), await makeOutfit(user, 'B')];
      const eventId = await makeEvent(user, {
        startAt: `${day(7)}T10:00:00Z`,
        endAt: `${day(9)}T10:00:00Z`,
        timezone: 'UTC',
      });
      const body = { outfitId: a.id, date: day(7), calendarEventId: eventId };
      await plan(user, body).expect(201);

      await plan(user, body).expect(200); // the same plan again
      await plan(user, { ...body, outfitId: b.id }).expect(409); // another outfit
      await plan(user, { ...body, date: day(8) }).expect(409); // the same outfit on another day
      expect(await count(user)).toBe(1);
    });

    describe('when requests race', () => {
      it('lets exactly one of several different outfits into a day', async () => {
        const user = await signUp();
        const outfits = await Promise.all(
          Array.from({ length: 6 }, (_, i) => makeOutfit(user, `O${i}`)),
        );

        const results = await Promise.all(
          outfits.map((o) => plan(user, { outfitId: o.id, date: day(10) })),
        );

        const statuses = results.map((r) => r.status).sort();
        expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
        expect(await count(user)).toBe(1);
        for (const r of results.filter((x) => x.status === 409)) {
          expect(r.body.error.code).toBe('SCHEDULE_SLOT_TAKEN');
        }
      });

      it('answers the one entry to every copy of the same request, creating it once', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);

        const results = await Promise.all(
          Array.from({ length: 6 }, () => plan(user, { outfitId: outfit.id, date: day(10) })),
        );

        expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
        expect(new Set(results.map((r) => r.body.data.scheduleId)).size).toBe(1);
        expect(await count(user)).toBe(1);
      });

      it("lets exactly one of several different outfits into an event's slot", async () => {
        const user = await signUp();
        const outfits = await Promise.all(
          Array.from({ length: 6 }, (_, i) => makeOutfit(user, `O${i}`)),
        );
        const eventId = await makeEvent(user, { startAt: `${day(10)}T10:00:00Z`, timezone: 'UTC' });

        const results = await Promise.all(
          outfits.map((o) =>
            plan(user, { outfitId: o.id, date: day(10), calendarEventId: eventId }),
          ),
        );

        expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
        expect(await count(user)).toBe(1);
      });
    });

    describe('ownership', () => {
      it("answers 404 for another user's outfit exactly as for an unknown one, writing nothing", async () => {
        const [me, other] = [await signUp(), await signUp()];
        const theirs = await makeOutfit(other);

        const foreign = await plan(me, { outfitId: theirs.id, date: day(1) }).expect(404);
        const unknown = await plan(me, { outfitId: 'does-not-exist', date: day(1) }).expect(404);

        expect(foreign.body.error.code).toBe('OUTFIT_NOT_FOUND');
        expect(foreign.body.error.message).toBe(unknown.body.error.message);
        expect(JSON.stringify(foreign.body)).not.toContain(theirs.id);
        expect(await count(me)).toBe(0);
      });

      it("answers 404 for another user's event exactly as for an unknown one, writing nothing", async () => {
        const [me, other] = [await signUp(), await signUp()];
        const mine = await makeOutfit(me);
        const theirEvent = await makeEvent(other, {
          startAt: `${day(1)}T10:00:00Z`,
          timezone: 'UTC',
        });

        const foreign = await plan(me, {
          outfitId: mine.id,
          date: day(1),
          calendarEventId: theirEvent,
        }).expect(404);
        const unknown = await plan(me, {
          outfitId: mine.id,
          date: day(1),
          calendarEventId: 'does-not-exist',
        }).expect(404);

        expect(foreign.body.error.code).toBe('CALENDAR_EVENT_NOT_FOUND');
        expect(foreign.body.error.message).toBe(unknown.body.error.message);
        expect(await count(me)).toBe(0);
      });

      it("keeps users' slots apart: two users can plan the same day", async () => {
        const [me, other] = [await signUp(), await signUp()];
        await plan(me, { outfitId: (await makeOutfit(me)).id, date: day(1) }).expect(201);
        await plan(other, { outfitId: (await makeOutfit(other)).id, date: day(1) }).expect(201);
      });
    });

    describe('the date of an event entry', () => {
      it('must fall on the event day (single-day event)', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        const eventId = await makeEvent(user, { startAt: `${day(3)}T10:00:00Z`, timezone: 'UTC' });
        const body = { outfitId: outfit.id, calendarEventId: eventId };

        for (const date of [day(2), day(4)]) {
          const res = await plan(user, { ...body, date }).expect(400);
          expect(res.body.error.code).toBe('SCHEDULE_DATE_OUTSIDE_EVENT');
        }
        await plan(user, { ...body, date: day(3) }).expect(201);
        expect(await count(user)).toBe(1);
      });

      it('may be any day of a multi-day event, and not the days around it', async () => {
        const user = await signUp();
        const outfits = await Promise.all([1, 2, 3, 4, 5].map((i) => makeOutfit(user, `O${i}`)));
        const eventId = await makeEvent(user, {
          startAt: `${day(10)}T22:00:00Z`,
          endAt: `${day(12)}T02:00:00Z`,
          timezone: 'UTC',
        });
        const at = (date: string, i: number): request.Test =>
          plan(user, { outfitId: outfits[i]?.id, date, calendarEventId: eventId });

        await at(day(9), 0).expect(400);
        await at(day(13), 0).expect(400);
        await at(day(11), 0).expect(201); // a middle day
        // Another day of the same event is still the event's one slot.
        await at(day(12), 1).expect(409);
      });

      it('reads an all-day event from Google as exactly its days (end is exclusive)', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        const event = await prisma.calendarEvent.create({
          data: {
            userId: user.id,
            title: 'Conference',
            googleEventId: `g-${Date.now()}`,
            isAllDay: true,
            startAt: new Date(`${day(20)}T00:00:00Z`),
            endAt: new Date(`${day(22)}T00:00:00Z`),
            timezone: 'UTC',
          },
        });
        const body = { outfitId: outfit.id, calendarEventId: event.id };

        await plan(user, { ...body, date: day(19) }).expect(400);
        await plan(user, { ...body, date: day(22) }).expect(400); // the exclusive end
        await plan(user, { ...body, date: day(21) }).expect(201); // its last day
      });

      it('reads an all-day event made in the app (local midnight, no end) as its one local day', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        // The 21st begins at 18:30Z on the 20th in Colombo (UTC+5:30).
        const eventId = await makeEvent(user, {
          startAt: `${day(20)}T18:30:00Z`,
          isAllDay: true,
          timezone: 'Asia/Colombo',
        });
        const body = { outfitId: outfit.id, calendarEventId: eventId };

        await plan(user, { ...body, date: day(20) }).expect(400);
        await plan(user, { ...body, date: day(22) }).expect(400);
        await plan(user, { ...body, date: day(21) }).expect(201);
      });

      it("is read in the event's own time zone near midnight", async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        // 20:00Z on the 30th is 01:30 on the 31st in Colombo, 20:00 on the 30th in UTC.
        const eventId = await makeEvent(user, {
          startAt: `${day(30)}T20:00:00Z`,
          timezone: 'Asia/Colombo',
        });
        const body = { outfitId: outfit.id, calendarEventId: eventId };

        await plan(user, { ...body, date: day(30) }).expect(400);
        await plan(user, { ...body, date: day(31) }).expect(201);
      });
    });

    describe('validation', () => {
      it.each([
        ['an impossible date', { date: '2026-02-30' }],
        ['a month past 12', { date: '2026-13-01' }],
        ['a non-leap Feb 29', { date: '2027-02-29' }],
        ['a datetime', { date: '2026-11-08T00:00:00Z' }],
        ['a slash date', { date: '2026/11/08' }],
        ['a short month', { date: '2026-1-5' }],
        ['a number', { date: 20261108 }],
        ['a missing date', { date: undefined }],
        ['notes over 500 characters', { date: '2026-11-08', notes: 'a'.repeat(501) }],
        ['an unknown key', { date: '2026-11-08', userId: 'someone' }],
      ])('answers 400 VALIDATION_ERROR for %s, writing nothing', async (_name, patch) => {
        const user = await signUp();
        const outfit = await makeOutfit(user);

        const res = await plan(user, { outfitId: outfit.id, ...patch }).expect(400);

        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(await count(user)).toBe(0);
      });

      it('accepts a real leap day and notes of exactly 500 characters', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        await plan(user, {
          outfitId: outfit.id,
          date: '2028-02-29',
          notes: 'a'.repeat(500),
        }).expect(201);
      });
    });

    describe('the cap on upcoming entries', () => {
      async function fillToCap(user: User, outfitId: string, from: number): Promise<void> {
        await prisma.outfitSchedule.createMany({
          data: Array.from({ length: MAX_FUTURE_SCHEDULE_ENTRIES }, (_, i) => ({
            userId: user.id,
            outfitId,
            date: new Date(Date.UTC(2040, 0, from + i)),
          })),
        });
      }

      it('refuses a new entry past the cap with 409 SCHEDULE_LIMIT_EXCEEDED', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        await fillToCap(user, outfit.id, 1);

        const res = await plan(user, { outfitId: outfit.id, date: day(1) }).expect(409);

        expect(res.body.error.code).toBe('SCHEDULE_LIMIT_EXCEEDED');
        expect(await count(user)).toBe(MAX_FUTURE_SCHEDULE_ENTRIES);
      });

      it('still answers a retry of an existing plan at the cap', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        await fillToCap(user, outfit.id, 1);

        // 2040-01-02 is one of the filled days.
        await plan(user, { outfitId: outfit.id, date: '2040-01-02' }).expect(200);
      });

      it('does not count entries in the past', async () => {
        const user = await signUp();
        const outfit = await makeOutfit(user);
        await prisma.outfitSchedule.createMany({
          data: Array.from({ length: MAX_FUTURE_SCHEDULE_ENTRIES }, (_, i) => ({
            userId: user.id,
            outfitId: outfit.id,
            date: new Date(Date.UTC(2020, 0, 1 + i)),
          })),
        });

        await plan(user, { outfitId: outfit.id, date: day(1) }).expect(201);
      });

      it("does not count another user's entries", async () => {
        const [me, other] = [await signUp(), await signUp()];
        await fillToCap(other, (await makeOutfit(other)).id, 1);
        await plan(me, { outfitId: (await makeOutfit(me)).id, date: day(1) }).expect(201);
      });
    });
  });

  describe('GET /schedule', () => {
    it('lists the range inclusively, oldest day first, then in the order planned', async () => {
      const user = await signUp();
      const [a, b, c, d] = await Promise.all(['A', 'B', 'C', 'D'].map((n) => makeOutfit(user, n)));
      const eventId = await makeEvent(user, { startAt: `${day(2)}T10:00:00Z`, timezone: 'UTC' });
      // Planned out of day order, two on one day (general + event), plus two outside the range.
      await plan(user, { outfitId: d?.id, date: day(9) }).expect(201);
      await plan(user, { outfitId: c?.id, date: day(2) }).expect(201);
      await plan(user, { outfitId: a?.id, date: day(2), calendarEventId: eventId }).expect(201);
      await plan(user, { outfitId: b?.id, date: day(0) }).expect(201);
      await plan(user, { outfitId: a?.id, date: day(-1) }).expect(201);
      await plan(user, { outfitId: a?.id, date: day(10) }).expect(201);

      const res = await user.get(`/schedule?from=${day(0)}&to=${day(9)}`).expect(200);

      expect(
        res.body.data.map((e: { outfit: { name: string }; date: string }) => [
          e.date,
          e.outfit.name,
        ]),
      ).toEqual([
        [day(0), 'B'],
        [day(2), 'C'],
        [day(2), 'A'],
        [day(9), 'D'],
      ]);
      expect(res.body.meta.pagination).toEqual({ page: 1, pageSize: 20, total: 4, totalPages: 1 });
      expect(res.body.data[2].calendarEventId).toBe(eventId);
      expect(res.body.data[0].calendarEventId).toBeNull();
    });

    it('pages without repeating or skipping, and reports the totals', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);
      for (let i = 0; i < 5; i += 1) await plan(user, { outfitId: outfit.id, date: day(i) });

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const res = await user
          .get(`/schedule?from=${day(0)}&to=${day(10)}&page=${page}&pageSize=2`)
          .expect(200);
        expect(res.body.meta.pagination).toEqual({ page, pageSize: 2, total: 5, totalPages: 3 });
        seen.push(...res.body.data.map((e: { date: string }) => e.date));
      }
      expect(seen).toEqual([day(0), day(1), day(2), day(3), day(4)]);

      const past = await user
        .get(`/schedule?from=${day(0)}&to=${day(10)}&page=4&pageSize=2`)
        .expect(200);
      expect(past.body.data).toEqual([]);
    });

    it("shows only the caller's own entries, and signs preview URLs", async () => {
      const [me, other] = [await signUp(), await signUp()];
      const mine = await makeOutfit(me, 'Mine', 'users/m/o/preview.webp');
      await plan(me, { outfitId: mine.id, date: day(1) }).expect(201);
      await plan(other, { outfitId: (await makeOutfit(other, 'Theirs')).id, date: day(1) }).expect(
        201,
      );

      const res = await me.get(`/schedule?from=${day(0)}&to=${day(2)}`).expect(200);

      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].outfit.name).toBe('Mine');
      expect(res.body.data[0].outfit.previewUrl).toMatch(/^https?:\/\//);
      expect(JSON.stringify(res.body)).not.toContain('Theirs');
    });

    it.each([
      ['no range', ''],
      ['no to', `?from=${day(0)}`],
      ['no from', `?to=${day(0)}`],
      ['to before from', `?from=${day(1)}&to=${day(0)}`],
      ['a range of 93 days', '?from=2026-07-01&to=2026-10-01'],
      ['an impossible date', '?from=2026-02-30&to=2026-03-05'],
      ['a datetime', `?from=${day(0)}T00:00:00Z&to=${day(1)}`],
      ['a page size over 100', `?from=${day(0)}&to=${day(1)}&pageSize=101`],
      ['page 0', `?from=${day(0)}&to=${day(1)}&page=0`],
    ])('answers 400 VALIDATION_ERROR for %s', async (_name, query) => {
      const user = await signUp();
      const res = await user.get(`/schedule${query}`).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('accepts the longest range (92 days) and a one-day range', async () => {
      const user = await signUp();
      await user.get('/schedule?from=2026-07-01&to=2026-09-30').expect(200);
      await user.get(`/schedule?from=${day(0)}&to=${day(0)}`).expect(200);
    });
  });

  describe('DELETE /schedule/:id', () => {
    it("removes the caller's entry (204) and frees its slot", async () => {
      const user = await signUp();
      const [a, b] = [await makeOutfit(user, 'A'), await makeOutfit(user, 'B')];
      const created = await plan(user, { outfitId: a.id, date: day(1) }).expect(201);
      const id = created.body.data.scheduleId as string;

      await user.delete(`/schedule/${id}`).expect(204);

      expect(await count(user)).toBe(0);
      expect(await prisma.outfit.count({ where: { id: a.id } })).toBe(1);
      await plan(user, { outfitId: b.id, date: day(1) }).expect(201); // the day is free again
    });

    it("answers 404 for another user's entry exactly as for an unknown one, and leaves it alone", async () => {
      const [me, other] = [await signUp(), await signUp()];
      const theirs = await plan(other, {
        outfitId: (await makeOutfit(other)).id,
        date: day(1),
      }).expect(201);
      const id = theirs.body.data.scheduleId as string;

      const foreign = await me.delete(`/schedule/${id}`).expect(404);
      const unknown = await me.delete('/schedule/does-not-exist').expect(404);

      expect(foreign.body.error.code).toBe('SCHEDULE_NOT_FOUND');
      expect(foreign.body.error.message).toBe(unknown.body.error.message);
      expect(await count(other)).toBe(1);
    });

    it('answers 404 the second time', async () => {
      const user = await signUp();
      const created = await plan(user, { outfitId: (await makeOutfit(user)).id, date: day(1) });
      await user.delete(`/schedule/${created.body.data.scheduleId}`).expect(204);
      await user.delete(`/schedule/${created.body.data.scheduleId}`).expect(404);
    });
  });

  describe('deleting what an entry points at', () => {
    it('removes the entry with its outfit', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);
      await plan(user, { outfitId: outfit.id, date: day(1) }).expect(201);

      await user.delete(`/outfits/${outfit.id}`).expect(204);

      expect(await count(user)).toBe(0);
    });

    it("removes an event's entry with the event, and keeps the day's own entry on the same date", async () => {
      const user = await signUp();
      const [a, b] = [await makeOutfit(user, 'A'), await makeOutfit(user, 'B')];
      const eventId = await makeEvent(user, { startAt: `${day(1)}T10:00:00Z`, timezone: 'UTC' });
      await plan(user, { outfitId: a.id, date: day(1) }).expect(201);
      await plan(user, { outfitId: b.id, date: day(1), calendarEventId: eventId }).expect(201);

      // With ON DELETE SET NULL the event's entry would become a second general entry for the day,
      // which the unique index forbids -- and the event could not be deleted at all.
      await user.delete(`/calendar/events/${eventId}`).expect(204);

      const left = await user.get(`/schedule?from=${day(0)}&to=${day(2)}`).expect(200);
      expect(left.body.data.map((e: { outfit: { name: string } }) => e.outfit.name)).toEqual(['A']);
    });
  });

  describe('the database guard behind the slots', () => {
    it('rejects a second general entry for a day, and a second entry for an event', async () => {
      const user = await signUp();
      const outfit = await makeOutfit(user);
      const eventId = await makeEvent(user, { startAt: `${day(1)}T10:00:00Z`, timezone: 'UTC' });
      const general = {
        userId: user.id,
        outfitId: outfit.id,
        date: new Date(`${day(1)}T00:00:00Z`),
      };

      await prisma.outfitSchedule.create({ data: general });
      await expect(prisma.outfitSchedule.create({ data: general })).rejects.toThrow();

      const forEvent = { ...general, calendarEventId: eventId };
      await prisma.outfitSchedule.create({ data: forEvent });
      await expect(
        prisma.outfitSchedule.create({
          data: { ...forEvent, date: new Date(`${day(2)}T00:00:00Z`) },
        }),
      ).rejects.toThrow();
    });
  });
});
