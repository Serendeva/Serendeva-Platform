import type request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createAuditApp, type AuditApp, type AuditUser } from './support/audit-app';

/**
 * Input limits and server-owned fields across the user-facing routes (SECURITY.md §5.3): a client
 * can neither set what the server owns (owner, status, provenance, counters) nor push a list past its
 * bounds, and a hostile page number is a clean 400 or an empty page, never a 500.
 */
const DOMAIN = '@e2e-limits.test';
const API = '/api/v1';

describe('Input limits and server-owned fields (e2e)', () => {
  let ctx: AuditApp;
  let user: AuditUser;
  let other: AuditUser;
  let garmentId: string;
  let outfitId: string;
  let eventId: string;

  beforeAll(async () => {
    ctx = await createAuditApp(DOMAIN);
    user = await ctx.newUser('me');
    other = await ctx.newUser('other');
    await ctx
      .http()
      .put(`${API}/users/me/consents/body-data`)
      .set(bearer(user))
      .send({ granted: true })
      .expect(200);
    const db = ctx.prisma;
    garmentId = (
      await db.garment.create({
        data: { userId: user.id, status: 'READY', category: 'TOP', originalImageKey: 'o.jpg' },
      })
    ).id;
    outfitId = (await db.outfit.create({ data: { userId: user.id, name: 'Mine' } })).id;
    eventId = (
      await db.calendarEvent.create({
        data: { userId: user.id, title: 'Mine', startAt: new Date('2030-03-10T10:00:00Z') },
      })
    ).id;
  });

  afterAll(async () => {
    await ctx?.cleanup();
    await ctx?.close();
  });

  const send = (method: 'post' | 'put' | 'patch', path: string, body: object): request.Test =>
    ctx.http()[method](`${API}${path}`).set(bearer(user)).send(body);

  describe('a client cannot set what the server owns', () => {
    const START = '2030-01-01T10:00:00Z';
    type Method = 'post' | 'put' | 'patch';
    // [what is sent, method, path with {event} {garment} {outfit}, body]
    const cases: Array<[string, Method, string, () => object]> = [
      [
        'an owner on a new event',
        'post',
        '/calendar/events',
        () => ({ title: 'x', startAt: START, userId: other.id }),
      ],
      [
        'a Google id on a new event',
        'post',
        '/calendar/events',
        () => ({ title: 'x', startAt: START, googleEventId: 'g_forged' }),
      ],
      ['an owner on an event', 'patch', '/calendar/events/{event}', () => ({ userId: other.id })],
      [
        'an owner on a garment',
        'patch',
        '/wardrobe/garments/{garment}',
        () => ({ userId: other.id }),
      ],
      [
        'a status on a garment',
        'patch',
        '/wardrobe/garments/{garment}',
        () => ({ status: 'FAILED' }),
      ],
      [
        'a wear counter on a garment',
        'patch',
        '/wardrobe/garments/{garment}',
        () => ({ wearCount: 99 }),
      ],
      [
        'another user storage key',
        'patch',
        '/wardrobe/garments/{garment}',
        () => ({ processedImageKey: `users/${other.id}/g/p.webp` }),
      ],
      [
        'provenance flags on an outfit',
        'post',
        '/outfits',
        () => ({ garmentIds: [garmentId], isGenerated: true, isSaved: true, userId: other.id }),
      ],
      [
        'an owner on a schedule entry',
        'post',
        '/schedule',
        () => ({ outfitId, date: '2030-05-05', userId: other.id }),
      ],
      [
        'a date on a wear',
        'post',
        '/outfits/{outfit}/wear',
        () => ({ wornAt: '2020-01-01T00:00:00Z' }),
      ],
      [
        'a timestamp on the consent',
        'put',
        '/users/me/consents/body-data',
        () => ({ granted: true, bodyDataConsentAt: '2020-01-01T00:00:00Z' }),
      ],
      [
        'a provenance on body metrics',
        'put',
        '/users/me/body-metrics',
        () => ({ height: 170, source: 'scan', confidence: 1 }),
      ],
    ];

    // Some schemas reject an unknown key (400) and some strip it (2xx): both are safe, what matters is
    // that the server-owned value never reaches the database. A 500 is never acceptable.
    it.each(cases)(
      '%s is refused or ignored, and stores nothing of it',
      async (_n, method, path, body) => {
        const url = path
          .replace('{event}', eventId)
          .replace('{garment}', garmentId)
          .replace('{outfit}', outfitId);
        const res = await send(method, url, body());
        expect(res.status).toBeLessThan(500);
        if (res.status === 400) expect(res.body.error.code).toBe('VALIDATION_ERROR');
        const db = ctx.prisma;
        expect(await db.calendarEvent.count({ where: { userId: other.id } })).toBe(0);
        expect(await db.calendarEvent.count({ where: { googleEventId: 'g_forged' } })).toBe(0);
        const g = await db.garment.findUniqueOrThrow({ where: { id: garmentId } });
        expect([g.userId, g.status, g.wearCount, g.processedImageKey]).toEqual([
          user.id,
          'READY',
          0,
          null,
        ]);
        expect(await db.outfit.count({ where: { userId: user.id, isGenerated: true } })).toBe(0);
        expect(await db.outfitSchedule.count({ where: { userId: other.id } })).toBe(0);
        expect(await db.outfitHistory.count({ where: { userId: user.id } })).toBe(0);
        const consentAt = (await db.user.findUniqueOrThrow({ where: { id: user.id } }))
          .bodyDataConsentAt;
        expect(consentAt?.getUTCFullYear()).not.toBe(2020);
        expect(
          await db.bodyMetrics.count({ where: { userId: user.id, NOT: { source: 'manual' } } }),
        ).toBe(0);
        expect(await db.garment.count({ where: { userId: other.id } })).toBe(0);
      },
    );
  });

  describe('lists bound their page parameters', () => {
    const lists = [
      '/wardrobe/garments',
      '/outfits',
      '/jobs',
      '/calendar/events?from=2030-01-01&to=2030-12-31',
      '/schedule?from=2030-01-01&to=2030-01-31',
    ];
    const join = (url: string, query: string): string =>
      `${API}${url}${url.includes('?') ? '&' : '?'}${query}`;

    describe.each(lists)('%s', (url) => {
      it.each(['page=0', 'page=-1', 'page=abc', 'pageSize=0', 'pageSize=101', 'pageSize=1.5'])(
        'rejects %s with a 400',
        async (query) => {
          const res = await ctx.http().get(join(url, query)).set(bearer(user));
          expect(res.status, query).toBe(400);
          expect(res.body.error.code).toBe('VALIDATION_ERROR');
        },
      );

      it('answers an absurd page number with an empty page or a 400, never a 500', async () => {
        const res = await ctx
          .http()
          .get(join(url, 'page=999999999&pageSize=100'))
          .set(bearer(user));
        expect([200, 400]).toContain(res.status);
        if (res.status === 200) expect(res.body.data).toEqual([]);
      });
    });
  });

  describe('Google Calendar disconnect', () => {
    it('removes the connection, the imported events and the plans for them, and only the caller own', async () => {
      const db = ctx.prisma;
      const connection = (id: string): Promise<unknown> =>
        db.calendarConnection.create({
          data: {
            userId: id,
            accessTokenEnc: 'ENC-A',
            refreshTokenEnc: 'ENC-R',
            tokenExpiresAt: new Date(Date.now() + 3_600_000),
            scope: 'calendar',
          },
        });
      await connection(user.id);
      await connection(other.id);
      const imported = await db.calendarEvent.create({
        data: {
          userId: user.id,
          title: 'From Google',
          startAt: new Date('2030-04-01T10:00:00Z'),
          googleEventId: 'g_imported',
        },
      });
      await db.outfitSchedule.create({
        data: {
          userId: user.id,
          outfitId,
          calendarEventId: imported.id,
          date: new Date('2030-04-01'),
        },
      });
      const otherImported = await db.calendarEvent.create({
        data: {
          userId: other.id,
          title: 'Other Google',
          startAt: new Date('2030-04-01T10:00:00Z'),
          googleEventId: 'g_other',
        },
      });

      await ctx.http().delete(`${API}/calendar/sync/google`).set(bearer(user)).expect(204);
      await ctx.http().delete(`${API}/calendar/sync/google`).set(bearer(user)).expect(204);

      expect(await db.calendarConnection.count({ where: { userId: user.id } })).toBe(0);
      expect(await db.calendarEvent.findUnique({ where: { id: imported.id } })).toBeNull();
      expect(await db.outfitSchedule.count({ where: { calendarEventId: imported.id } })).toBe(0);
      // Their own manual event and the outfit survive; so does everything of the other account.
      expect(await db.calendarEvent.findUnique({ where: { id: eventId } })).not.toBeNull();
      expect(await db.outfit.findUnique({ where: { id: outfitId } })).not.toBeNull();
      expect(await db.calendarConnection.count({ where: { userId: other.id } })).toBe(1);
      expect(await db.calendarEvent.findUnique({ where: { id: otherImported.id } })).not.toBeNull();
    });
  });

  describe('body metrics bounds (documented ranges)', () => {
    const put = (body: object): request.Test =>
      ctx.http().put(`${API}/users/me/body-metrics`).set(bearer(user)).send(body);

    beforeAll(async () => {
      await ctx
        .http()
        .put(`${API}/users/me/consents/body-data`)
        .set(bearer(user))
        .send({ granted: true })
        .expect(200);
    });

    it.each([
      ['height', 50, 260],
      ['footWidth', 4, 20],
    ] as const)(
      '%s accepts both ends of %i-%i and refuses a hair beyond',
      async (field, min, max) => {
        await put({ [field]: min }).expect(200);
        await put({ [field]: max }).expect(200);
        for (const bad of [min - 0.01, max + 0.01]) {
          const res = await put({ [field]: bad });
          expect(res.status, `${field}=${bad}`).toBe(400);
        }
      },
    );

    it.each([
      ['a string', { height: '170' }],
      ['a nested object', { height: { value: 170 } }],
      ['an empty body', {}],
    ])('refuses %s', async (_name, body) => {
      const res = await put(body);
      expect(res.status).toBe(400);
    });
  });
});
