import type request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createAuditApp, type AuditApp, type AuditUser } from './support/audit-app';

/**
 * Cross-user (IDOR) sweep, SECURITY.md §4.3: "tests that assert cross-user access returns 404".
 * For every route that takes an id of a user-owned thing, user B using user A's real id must get
 * EXACTLY the answer B gets for an id that does not exist (status, error code, message and body
 * shape, minus the timestamp and the echoed path), must change nothing of A's, and the owner must
 * still be served (the positive control that makes the 404 meaningful).
 *
 * Some rows put the foreign id behind a check that would fail LATER (a Google-synced event is
 * read-only, a date must fall on the event day): those are the oracles where a 409/400 instead of a
 * 404 would confirm that the foreign row exists.
 */
const DOMAIN = '@e2e-idor.test';
const UNKNOWN = 'cmunknown0000000000000000';
let seq = 0;
/** A distinct day per call: a user holds one general schedule entry per day. */
const nextDay = (): Date => new Date(Date.UTC(2032, 0, 1 + ++seq));

type Json = Record<string, unknown>;

interface Seed {
  /** The owner's id of the thing under test. */
  readonly id: string;
  readonly [extra: string]: string;
}

interface Case {
  readonly name: string;
  readonly seed: (owner: AuditUser, other: AuditUser) => Promise<Seed>;
  readonly call: (as: AuditUser, seed: Seed, id: string) => request.Test;
  /** The status B gets for A's id and for an unknown id alike. */
  readonly expected: number;
  /** What the owner gets (null: the owner path needs more fixture than this sweep builds). */
  readonly ownerStatus: number | null;
  /** True while A's data is exactly as seeded. */
  readonly intact: (seed: Seed) => Promise<boolean>;
  /** A well-formed id of something that does not exist, when a bare string would fail validation. */
  readonly unknown?: string;
}

// What an answer must not give away: the same status, code, message and shape for both ids.
function comparable(res: request.Response, id: string): { status: number; body: unknown } {
  const text = JSON.stringify(res.body ?? null)
    .split(id)
    .join(':id');
  const body = JSON.parse(text) as Json & { error?: Json };
  if (body.error) delete body.error.timestamp;
  return { status: res.status, body };
}

describe('Cross-user access (IDOR) sweep (e2e)', () => {
  let ctx: AuditApp;
  let a: AuditUser;
  let b: AuditUser;
  let db: AuditApp['prisma'];

  beforeAll(async () => {
    ctx = await createAuditApp(DOMAIN);
    db = ctx.prisma;
    a = await ctx.newUser('owner');
    b = await ctx.newUser('intruder');
  });

  afterAll(async () => {
    await ctx?.prisma.vendor.deleteMany({ where: { contactEmail: { contains: DOMAIN } } });
    await ctx?.cleanup();
    await ctx?.close();
  });

  const as = (u: AuditUser, t: request.Test): request.Test => t.set(bearer(u));
  const http = (): ReturnType<AuditApp['http']> => ctx.http();
  const API = '/api/v1';

  const garment = (owner: AuditUser): Promise<Seed> =>
    db.garment
      .create({
        data: {
          userId: owner.id,
          status: 'READY',
          name: 'Owner shirt',
          category: 'TOP',
          originalImageKey: `users/${owner.id}/garments/g/original.jpg`,
        },
      })
      .then((g) => ({ id: g.id }));
  const garmentIntact = async (s: Seed): Promise<boolean> =>
    (await db.garment.findUnique({ where: { id: s.id } }))?.name === 'Owner shirt';

  const outfit = (owner: AuditUser): Promise<Seed> =>
    db.outfit
      .create({ data: { userId: owner.id, name: 'Owner look' } })
      .then((o) => ({ id: o.id }));
  const outfitIntact = async (s: Seed): Promise<boolean> => {
    const o = await db.outfit.findUnique({ where: { id: s.id } });
    return o?.name === 'Owner look' && o.isSaved === false;
  };

  const event = (owner: AuditUser, google = false): Promise<Seed> =>
    db.calendarEvent
      .create({
        data: {
          userId: owner.id,
          title: 'Owner event',
          startAt: new Date('2030-03-10T10:00:00Z'),
          endAt: new Date('2030-03-10T12:00:00Z'),
          googleEventId: google ? `g-owner-${++seq}` : null,
        },
      })
      .then((e) => ({ id: e.id }));
  const eventIntact = async (s: Seed): Promise<boolean> =>
    (await db.calendarEvent.findUnique({ where: { id: s.id } }))?.title === 'Owner event';

  /** `{id}` in `url` becomes the id under test; `body` may use the seed (own fixtures of the caller). */
  const route = (
    name: string,
    seed: Case['seed'],
    expected: number,
    ownerStatus: number | null,
    intact: Case['intact'],
    extra: { body?: (seed: Seed) => object; unknown?: string } = {},
  ): Case => {
    const [method, url] = name.split(' ') as ['GET' | 'POST' | 'PATCH' | 'DELETE', string];
    return {
      name,
      seed,
      expected,
      ownerStatus,
      intact,
      unknown: extra.unknown,
      call: (u, s, id) => {
        const req = as(
          u,
          http()[method.toLowerCase() as 'get'](`${API}${url.replace('{id}', id)}`),
        );
        return extra.body ? req.send(extra.body({ ...s, id })) : req;
      },
    };
  };
  const outfitWithAvatar: Case['seed'] = async (owner, other) => {
    // B has a READY avatar, so the only thing that can differ is the outfit lookup.
    await db.avatar.create({
      data: {
        userId: other.id,
        status: 'READY',
        meshKey: `users/${other.id}/avatar/a/model.glb`,
        processedAt: new Date(),
      },
    });
    return outfit(owner);
  };
  const exists = (model: 'outfit' | 'outfitSchedule' | 'processingJob') => async (s: Seed) =>
    (await (db[model] as { count: (a: object) => Promise<number> }).count({
      where: { id: s.id },
    })) === 1;

  const cases: Case[] = [
    route('GET /wardrobe/garments/{id}', garment, 404, 200, garmentIntact),
    route('PATCH /wardrobe/garments/{id}', garment, 404, 200, garmentIntact, {
      body: () => ({ name: 'Hijacked' }),
    }),
    route('DELETE /wardrobe/garments/{id}', garment, 404, 204, garmentIntact),
    route('GET /wardrobe/garments/{id}/3d', garment, 404, 200, garmentIntact),
    route('GET /outfits/{id}', outfit, 404, 200, outfitIntact),
    route('POST /outfits/{id}/save', outfit, 404, 200, outfitIntact),
    route(
      'POST /outfits/{id}/wear',
      outfit,
      404,
      201,
      async (s) =>
        (await outfitIntact(s)) &&
        (await db.outfitHistory.count({ where: { outfitId: s.id } })) === 0,
      { body: () => ({}) },
    ),
    route('DELETE /outfits/{id}', outfit, 404, 204, outfitIntact),
    // The owner path of a try-on needs an avatar, garments and a worker: not built here.
    route('POST /avatar/try-on', outfitWithAvatar, 404, null, exists('outfit'), {
      body: (s) => ({ outfitId: s.id }),
    }),
    route('GET /calendar/events/{id}', (o) => event(o), 404, 200, eventIntact),
    route('PATCH /calendar/events/{id}', (o) => event(o), 404, 200, eventIntact, {
      body: () => ({ title: 'Hijacked' }),
    }),
    route('DELETE /calendar/events/{id}', (o) => event(o), 404, 204, eventIntact),
    route('GET /calendar/events/{id}/outfits', (o) => event(o), 404, 200, eventIntact),
    // Oracles: a Google-synced event answers its owner 409 CALENDAR_EVENT_READ_ONLY, never a stranger.
    route('PATCH /calendar/events/{id}', (o) => event(o, true), 404, 409, eventIntact, {
      body: () => ({ title: 'Hijacked' }),
    }),
    route('DELETE /calendar/events/{id}', (o) => event(o, true), 404, 409, eventIntact),
    route(
      'DELETE /schedule/{id}',
      async (owner) => {
        const { id: outfitId } = await outfit(owner);
        const entry = await db.outfitSchedule.create({
          data: { userId: owner.id, outfitId, date: nextDay() },
        });
        return { id: entry.id };
      },
      404,
      204,
      exists('outfitSchedule'),
    ),
    route(
      'POST /schedule',
      outfit,
      404,
      201,
      async (s) => (await db.outfitSchedule.count({ where: { outfitId: s.id } })) === 0,
      { body: (s) => ({ outfitId: s.id, date: '2033-05-05' }) },
    ),
    // Oracle: B's OWN outfit, the owner's event and a date off the event day. A 400
    // SCHEDULE_DATE_OUTSIDE_EVENT would confirm that the event exists.
    route(
      'POST /schedule',
      async (owner, other) => ({
        id: (await event(owner)).id,
        ownOutfit: (await outfit(other)).id,
      }),
      404,
      null,
      eventIntact,
      {
        body: (s) => ({
          outfitId: s.ownOutfit as string,
          calendarEventId: s.id,
          date: '2031-01-01',
        }),
      },
    ),
    route(
      'GET /jobs/{id}',
      async (owner) => ({
        id: (
          await db.processingJob.create({
            data: {
              type: 'garment:process',
              status: 'QUEUED',
              contractVersion: '1.1.0',
              payload: {},
              userId: owner.id,
            },
          })
        ).id,
      }),
      404,
      200,
      exists('processingJob'),
    ),
    // 204 for a token it does not hold, so it cannot be used to probe for tokens either.
    route(
      'DELETE /notifications/push-tokens',
      async (owner) => {
        const token = `ExponentPushToken[idor-${Date.now()}-xxxxxxxx]`;
        await db.pushToken.create({ data: { userId: owner.id, token, platform: 'IOS' } });
        return { id: token };
      },
      204,
      204,
      async (s) => (await db.pushToken.count({ where: { token: s.id } })) === 1,
      {
        body: (s) => ({ token: s.id }),
        unknown: 'ExponentPushToken[unknown-xxxxxxxxxxxx]',
      },
    ),
  ];

  describe.each(cases)('$name', (c) => {
    it('answers another user exactly as it answers an unknown id, and changes nothing', async () => {
      const seed = await c.seed(a, b);
      const foreign = await c.call(b, seed, seed.id);
      const missing = c.unknown ?? UNKNOWN;
      const unknown = await c.call(b, seed, missing);

      expect(foreign.status).toBe(c.expected);
      expect(comparable(foreign, seed.id)).toEqual(comparable(unknown, missing));
      expect(await c.intact(seed), 'the owner data is untouched').toBe(true);

      if (c.ownerStatus !== null) {
        // Positive control: the same call is served for the owner, so the 404 above is about ownership.
        const own = await c.call(a, seed, seed.id);
        expect(own.status).toBe(c.ownerStatus);
      }
    });
  });

  // Vendor-owned rows (BL-057): the same rule between two vendors. Separate accounts, because the
  // catalog routes need a vendor role and the consumer cases above must keep plain consumers.
  describe('vendor catalog items: vendor B with vendor A’s item id', () => {
    let vendorA: AuditUser;
    let vendorB: AuditUser;
    const CATALOG = `${API}/vendors/me/catalog`;

    const makeVendor = async (user: AuditUser, name: string): Promise<void> => {
      await db.$transaction(async (tx) => {
        const vendor = await tx.vendor.create({
          data: { name, slug: `${name}-${Date.now()}-${++seq}`, contactEmail: `${name}${DOMAIN}` },
        });
        await tx.vendorMember.create({
          data: { userId: user.id, vendorId: vendor.id, role: 'VENDOR_ADMIN' },
        });
        await tx.user.update({ where: { id: user.id }, data: { role: 'VENDOR_ADMIN' } });
      });
    };
    const seedItem = async (owner: AuditUser): Promise<Seed> => {
      const { vendorId } = await db.vendorMember.findUniqueOrThrow({
        where: { userId: owner.id },
        select: { vendorId: true },
      });
      const item = await db.catalogItem.create({
        data: {
          vendorId,
          name: 'Owner product',
          category: 'TOP',
          price: '20.00',
          productUrl: 'https://shop.example/owner',
          imageKey: `vendors/${vendorId}/catalog/x/original.jpg`,
        },
      });
      return { id: item.id };
    };
    const itemIntact = async (s: Seed): Promise<boolean> => {
      const row = await db.catalogItem.findUnique({ where: { id: s.id } });
      return row?.name === 'Owner product' && row.inStock;
    };

    const calls: ReadonlyArray<readonly [string, (u: AuditUser, id: string) => request.Test]> = [
      ['GET', (u, id) => as(u, http().get(`${CATALOG}/${id}`))],
      ['PATCH', (u, id) => as(u, http().patch(`${CATALOG}/${id}`).send({ inStock: false }))],
      [
        'PUT',
        (u, id) =>
          as(u, http().put(`${CATALOG}/${id}`))
            .field('name', 'Hijacked')
            .field('category', 'TOP')
            .field('price', '1.00')
            .field('productUrl', 'https://shop.example/x'),
      ],
      ['DELETE', (u, id) => as(u, http().delete(`${CATALOG}/${id}`))],
    ];

    beforeAll(async () => {
      vendorA = await ctx.newUser('vendor-owner');
      vendorB = await ctx.newUser('vendor-intruder');
      await makeVendor(vendorA, 'idor-a');
      await makeVendor(vendorB, 'idor-b');
    });

    it.each(calls)(
      '%s /vendors/me/catalog/{id}: answers like an unknown id and changes nothing',
      async (_method, call) => {
        const seed = await seedItem(vendorA);
        const foreign = await call(vendorB, seed.id);
        const unknown = await call(vendorB, UNKNOWN);

        expect(foreign.status).toBe(404);
        expect(comparable(foreign, seed.id)).toEqual(comparable(unknown, UNKNOWN));
        expect(await itemIntact(seed), 'the owner data is untouched').toBe(true);
        // Positive control: the owner is served, so the 404 above is about ownership.
        await as(vendorA, http().get(`${CATALOG}/${seed.id}`)).expect(200);
      },
    );
  });

  describe('things without an id in the path: B sees its own (empty) state, never the owner', () => {
    const OWNER_MARKERS: string[] = [];
    // A bystander with no data of their own: the earlier cases left rows behind for the bystander.
    let c: AuditUser;

    beforeAll(async () => {
      c = await ctx.newUser('bystander');
      const g = await garment(a);
      const o = await outfit(a);
      const e = await event(a);
      const s = await db.outfitSchedule.create({
        data: { userId: a.id, outfitId: o.id, date: nextDay(), notes: 'OWNER-NOTE' },
      });
      const j = await db.processingJob.create({
        data: {
          type: 'avatar:generate',
          status: 'COMPLETED',
          contractVersion: '1.1.0',
          payload: {},
          userId: a.id,
        },
      });
      await db.avatar.create({
        data: { userId: a.id, status: 'READY', meshKey: 'OWNER-MESH', thumbnailKey: 'OWNER-THUMB' },
      });
      await db.bodyMetrics.create({ data: { userId: a.id, height: 191.77, source: 'manual' } });
      await db.dataExport.create({ data: { userId: a.id, status: 'PENDING' } });
      await db.calendarConnection.create({
        data: {
          userId: a.id,
          accessTokenEnc: 'ENC-OWNER-ACCESS',
          refreshTokenEnc: 'ENC-OWNER-REFRESH',
          tokenExpiresAt: new Date(Date.now() + 3_600_000),
          scope: 'calendar',
        },
      });
      await db.userPreference.create({
        data: { userId: a.id, key: 'preferredStyles', value: ['VINTAGE'] },
      });
      OWNER_MARKERS.push(
        g.id,
        o.id,
        e.id,
        s.id,
        j.id,
        a.id,
        a.email,
        'OWNER-NOTE',
        'Owner shirt',
        '191.77',
      );
    });

    const lists: Array<[string, string]> = [
      ['GET /wardrobe/garments', `${API}/wardrobe/garments`],
      ['GET /outfits', `${API}/outfits`],
      ['GET /jobs', `${API}/jobs`],
      ['GET /jobs?status=active', `${API}/jobs?status=active`],
      ['GET /calendar/events', `${API}/calendar/events?from=2030-01-01&to=2030-12-31`],
      ['GET /schedule', `${API}/schedule?from=2032-01-01&to=2032-03-31`],
      ['GET /wardrobe/stats', `${API}/wardrobe/stats`],
      ['GET /users/me/preferences', `${API}/users/me/preferences`],
    ];

    it.each(lists)('%s never includes the owner rows', async (_name, url) => {
      const res = await as(c, http().get(url)).expect(200);
      const text = JSON.stringify(res.body);
      for (const marker of OWNER_MARKERS) expect(text, marker).not.toContain(marker);
      expect(text).not.toContain('VINTAGE');
      if (Array.isArray(res.body.data)) expect(res.body.data).toEqual([]);
    });

    it.each([
      ['GET /avatar', 'get', `${API}/avatar`, 404, 'AVATAR_NOT_FOUND'],
      [
        'GET /users/me/body-metrics',
        'get',
        `${API}/users/me/body-metrics`,
        404,
        'BODY_METRICS_NOT_FOUND',
      ],
      ['GET /users/me/data-export', 'get', `${API}/users/me/data-export`, 404, 'EXPORT_NOT_FOUND'],
    ] as const)(
      '%s is the bystander own "nothing yet", not the owner record',
      async (_n, method, url, status, code) => {
        const res = await as(c, http()[method](url));
        expect(res.status).toBe(status);
        expect(res.body.error.code).toBe(code);
        expect(JSON.stringify(res.body)).not.toMatch(/OWNER-|191\.77/);
      },
    );

    it('reports Google Calendar as not connected for the bystander', async () => {
      const res = await as(c, http().get(`${API}/calendar/sync/google`)).expect(200);
      expect(res.body.data).toEqual({ connected: false, provider: null, lastSyncedAt: null });
    });

    it('lets another user delete only their own avatar, metrics and Google connection', async () => {
      await as(c, http().delete(`${API}/avatar`));
      await as(c, http().delete(`${API}/users/me/body-metrics`)).expect(204);
      await as(c, http().delete(`${API}/calendar/sync/google`)).expect(204);
      await as(c, http().delete(`${API}/users/me`).send({ password: b.password })); // own account only

      expect(await db.avatar.count({ where: { userId: a.id } })).toBe(1);
      expect(await db.bodyMetrics.count({ where: { userId: a.id } })).toBe(1);
      expect(await db.calendarConnection.count({ where: { userId: a.id } })).toBe(1);
      expect(
        (await db.user.findUniqueOrThrow({ where: { id: a.id } })).deletionRequestedAt,
      ).toBeNull();
    });
  });
});
