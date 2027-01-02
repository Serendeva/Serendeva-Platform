import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createAuditApp, type AuditApp, type AuditUser } from './support/audit-app';

/**
 * Vendor analytics (BL-060): shoppers report impressions and clicks, vendors read k-anonymized aggregates
 * with a sign-in or with their API key. Runs against the real app, Postgres and Redis, because the point
 * is that the real queries (a grouped count, a filter through two relations) give what the pure rules expect.
 */
const DOMAIN = '@e2e-analytics.test';
const API = '/api/v1';
const EVENTS = `${API}/catalog/events`;
const ANALYTICS = `${API}/vendors/me/analytics`;
const BY_KEY = `${API}/vendor-api/analytics`;
const API_KEYS = `${API}/vendors/me/api-keys`;
const SHOPPERS = 21; // one more than the floor, so a bucket of 20 can lose one person

const period = new Date().toISOString().slice(0, 7);

describe('Vendor analytics (e2e)', () => {
  let ctx: AuditApp;
  let admin: AuditUser;
  let rival: AuditUser;
  let shoppers: AuditUser[];
  let vendorId: string;
  let topItem: string;
  let dressItem: string;
  let seq = 0;

  const shopperAt = (index: number): AuditUser => {
    const user = shoppers[index];
    if (!user) throw new Error(`no shopper ${index}`);
    return user;
  };

  async function verified(label: string): Promise<AuditUser> {
    const user = await ctx.newUser(label);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    return user;
  }

  async function registerVendor(user: AuditUser, name: string): Promise<string> {
    await ctx
      .http()
      .post(`${API}/vendors/register`)
      .set(bearer(user))
      .send({ name, contactEmail: `hello${++seq}${DOMAIN}` })
      .expect(201);
    const member = await ctx.prisma.vendorMember.findUniqueOrThrow({
      where: { userId: user.id },
      select: { vendorId: true },
    });
    return member.vendorId;
  }

  const newItem = (
    category: 'TOP' | 'BOTTOM' | 'DRESS' | 'ACCESSORY',
    over: { isActive?: boolean } = {},
  ) =>
    ctx.prisma.catalogItem
      .create({
        data: {
          vendorId,
          name: `${category} item`,
          category,
          price: '19.90',
          productUrl: 'https://shop.example/item',
          imageKey: `vendors/${vendorId}/catalog/x/processed.png`,
          availableSizes: ['M'],
          ...over,
        },
        select: { id: true },
      })
      .then((item) => item.id);

  /** `users` shoppers each with one impression and one click on the item. */
  const seedEvents = (itemId: string, users: AuthUserLike[], occurredAt?: Date) =>
    ctx.prisma.catalogEvent.createMany({
      data: users.flatMap((user) =>
        (['IMPRESSION', 'CLICK'] as const).map((type) => ({
          catalogItemId: itemId,
          vendorId,
          type,
          userId: user.id,
          ...(occurredAt ? { occurredAt } : {}),
        })),
      ),
    });

  /** One size recommendation on one of the vendor's items for each of the users. */
  async function seedSizes(size: string, users: AuthUserLike[]): Promise<void> {
    for (const user of users) {
      const outfit = await ctx.prisma.outfit.create({
        data: { userId: user.id },
        select: { id: true },
      });
      const item = await ctx.prisma.outfitItem.create({
        data: { outfitId: outfit.id, catalogItemId: topItem, category: 'TOP' },
        select: { id: true },
      });
      await ctx.prisma.sizeRecommendation.create({
        data: { outfitItemId: item.id, recommendedSize: size, confidence: 0.9 },
      });
    }
  }

  type AuthUserLike = { id: string };

  beforeAll(async () => {
    ctx = await createAuditApp(DOMAIN);
    admin = await verified('admin');
    rival = await verified('rival');
    vendorId = await registerVendor(admin, 'Atelier Analytics');
    await registerVendor(rival, 'Rival Analytics');
    shoppers = await Promise.all(Array.from({ length: SHOPPERS }, () => verified('shopper')));
    topItem = await newItem('TOP');
    dressItem = await newItem('DRESS');
  }, 120_000);

  afterAll(async () => {
    await ctx?.prisma.vendor.deleteMany({ where: { contactEmail: { contains: DOMAIN } } });
    await ctx?.cleanup();
    await ctx?.close();
  });

  describe('POST /catalog/events', () => {
    it('needs a sign-in and a verified email', async () => {
      await ctx
        .http()
        .post(EVENTS)
        .send({ catalogItemId: topItem, type: 'IMPRESSION' })
        .expect(401);
      const unverified = await ctx.newUser('unverified');
      const res = await ctx
        .http()
        .post(EVENTS)
        .set(bearer(unverified))
        .send({ catalogItemId: topItem, type: 'IMPRESSION' })
        .expect(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    });

    it('records the vendor from the item and the user from the token, and bumps the counter on a click', async () => {
      const shopper = shopperAt(0);
      await ctx
        .http()
        .post(EVENTS)
        .set(bearer(shopper))
        .send({ catalogItemId: topItem, type: 'IMPRESSION', context: { source: 'RECOMMENDATION' } })
        .expect(204);
      await ctx
        .http()
        .post(EVENTS)
        .set(bearer(shopper))
        .send({ catalogItemId: topItem, type: 'CLICK' })
        .expect(204);
      const rows = await ctx.prisma.catalogEvent.findMany({
        where: { catalogItemId: topItem, userId: shopper.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(rows.map((r) => [r.type, r.vendorId])).toEqual([
        ['IMPRESSION', vendorId],
        ['CLICK', vendorId],
      ]);
      expect(rows[0]?.context).toEqual({ source: 'RECOMMENDATION' });
      const item = await ctx.prisma.catalogItem.findUniqueOrThrow({ where: { id: topItem } });
      expect(item.clickCount).toBe(1);
      await ctx.prisma.catalogEvent.deleteMany({ where: { userId: shopper.id } });
    });

    it('counts the same event twice inside a minute once', async () => {
      const shopper = shopperAt(1);
      for (let i = 0; i < 3; i += 1) {
        await ctx
          .http()
          .post(EVENTS)
          .set(bearer(shopper))
          .send({ catalogItemId: topItem, type: 'IMPRESSION' })
          .expect(204);
      }
      expect(await ctx.prisma.catalogEvent.count({ where: { userId: shopper.id } })).toBe(1);
      await ctx.prisma.catalogEvent.deleteMany({ where: { userId: shopper.id } });
    });

    it('refuses a body that tries to name the vendor, the user or body data', async () => {
      const shopper = shopperAt(2);
      for (const extra of [
        { vendorId: 'other' },
        { userId: 'someone' },
        { context: { heightCm: 180 } },
      ]) {
        const res = await ctx
          .http()
          .post(EVENTS)
          .set(bearer(shopper))
          .send({ catalogItemId: topItem, type: 'IMPRESSION', ...extra })
          .expect(400);
        expect(res.body.success).toBe(false);
      }
      expect(await ctx.prisma.catalogEvent.count({ where: { userId: shopper.id } })).toBe(0);
    });

    it('answers 204 for an unknown or switched-off item and records nothing', async () => {
      const off = await newItem('ACCESSORY', { isActive: false });
      const shopper = shopperAt(3);
      for (const catalogItemId of ['no-such-item', off]) {
        await ctx
          .http()
          .post(EVENTS)
          .set(bearer(shopper))
          .send({ catalogItemId, type: 'CLICK' })
          .expect(204);
      }
      expect(await ctx.prisma.catalogEvent.count({ where: { userId: shopper.id } })).toBe(0);
    });

    it("does not count the vendor's own staff, but counts another vendor's", async () => {
      await ctx
        .http()
        .post(EVENTS)
        .set(bearer(admin))
        .send({ catalogItemId: topItem, type: 'CLICK' })
        .expect(204);
      expect(await ctx.prisma.catalogEvent.count({ where: { userId: admin.id } })).toBe(0);
      await ctx
        .http()
        .post(EVENTS)
        .set(bearer(rival))
        .send({ catalogItemId: topItem, type: 'CLICK' })
        .expect(204);
      expect(await ctx.prisma.catalogEvent.count({ where: { userId: rival.id } })).toBe(1);
      await ctx.prisma.catalogEvent.deleteMany({ where: { userId: rival.id } });
      await ctx.prisma.catalogItem.update({ where: { id: topItem }, data: { clickCount: 0 } });
    });
  });

  describe('GET /vendors/me/analytics', () => {
    it('refuses a sign-out, a plain shopper and a malformed month', async () => {
      await ctx.http().get(ANALYTICS).expect(401);
      await ctx
        .http()
        .get(ANALYTICS)
        .set(bearer(shopperAt(0)))
        .expect(403);
      await ctx.http().get(`${ANALYTICS}?period=2026-13`).set(bearer(admin)).expect(400);
      await ctx.http().get(`${ANALYTICS}?period=July`).set(bearer(admin)).expect(400);
    });

    it('hides everything for a vendor nobody has used, and sends no cache headers that keep it', async () => {
      const res = await ctx.http().get(ANALYTICS).set(bearer(admin)).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.data).toEqual({
        period,
        totals: { suppressed: true },
        topCategories: [],
        sizeDistribution: [],
      });
    });

    it('shows a bucket of 20 people, hides a bucket of 19, and covers the visible category beside a small hidden one', async () => {
      await seedEvents(topItem, shoppers.slice(0, 20));
      await seedEvents(dressItem, shoppers.slice(0, 5));
      const res = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      // 20 people in all: the totals are visible. DRESS has 5, so it is hidden; TOP has 20 and would give
      // DRESS away by subtraction, so it is hidden too.
      expect(res.body.data.totals).toEqual({
        suppressed: false,
        impressions: 25,
        clicks: 25,
        clickThroughRate: 100,
      });
      // Hidden buckets come after the visible ones, by name, so their place gives no count away.
      expect(res.body.data.topCategories).toEqual([
        { suppressed: true, category: 'DRESS' },
        { suppressed: true, category: 'TOP' },
      ]);

      // One person fewer and the totals themselves drop below the floor.
      await ctx.prisma.catalogEvent.deleteMany({ where: { userId: shopperAt(19).id } });
      await ctx.prisma.catalogEvent.deleteMany({ where: { userId: shopperAt(5).id } });
      const thin = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      expect(thin.body.data.totals).toEqual({ suppressed: true });
      expect(thin.body.data.topCategories.every((b: { suppressed: boolean }) => b.suppressed)).toBe(
        true,
      );
      await seedEvents(topItem, [shopperAt(19), shopperAt(5)]);
    });

    it('covers the smallest visible category while the hidden ones stand for fewer than 20 people', async () => {
      const accessory = await newItem('ACCESSORY');
      await seedEvents(accessory, shoppers.slice(0, 3));
      // DRESS (5 people) and ACCESSORY (3, among the same 5) are hidden and together are 5 people: the totals
      // minus TOP would hand their sum over, so TOP, the only visible category, is hidden too.
      const covered = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      expect(covered.body.data.totals.suppressed).toBe(false);
      expect(
        covered.body.data.topCategories.every((b: { suppressed: boolean }) => b.suppressed),
      ).toBe(true);

      // A second visible category lets TOP stay: only the smaller of the two is covered (the tie goes to the name).
      const bottom = await newItem('BOTTOM');
      await seedEvents(bottom, shoppers.slice(1, 21));
      const res = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      expect(res.body.data.topCategories).toEqual([
        { suppressed: false, category: 'TOP', impressions: 20, clicks: 20 },
        { suppressed: true, category: 'ACCESSORY' },
        { suppressed: true, category: 'BOTTOM' },
        { suppressed: true, category: 'DRESS' },
      ]);
    });

    it('computes the size shares from the recommendations on the vendor’s items', async () => {
      await seedSizes('L', shoppers.slice(0, 21));
      await seedSizes('M', shoppers.slice(0, 20));
      await seedSizes('XXL', shoppers.slice(0, 3));
      const res = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      // 44 recommendations: L 21 (48 %) is visible; XXL has 3 people and M, the smallest visible, covers it.
      expect(res.body.data.sizeDistribution).toEqual([
        { suppressed: false, size: 'L', share: 48 },
        { suppressed: true, size: 'M' },
        { suppressed: true, size: 'XXL' },
      ]);
    });

    it('keeps another vendor’s numbers out, and leaves months apart', async () => {
      const rivals = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(rival))
        .expect(200);
      expect(rivals.body.data.totals).toEqual({ suppressed: true });
      expect(rivals.body.data.topCategories).toEqual([]);
      expect(rivals.body.data.sizeDistribution).toEqual([]);

      await seedEvents(topItem, shoppers.slice(0, 20), new Date('2026-01-15T12:00:00.000Z'));
      const january = await ctx
        .http()
        .get(`${ANALYTICS}?period=2026-01`)
        .set(bearer(admin))
        .expect(200);
      expect(january.body.data.totals).toMatchObject({
        suppressed: false,
        impressions: 20,
        clicks: 20,
      });
      const defaultMonth = await ctx.http().get(ANALYTICS).set(bearer(admin)).expect(200);
      expect(defaultMonth.body.data.period).toBe(period);
    });

    it('carries no user reference of any kind', async () => {
      const res = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      const text = JSON.stringify(res.body);
      for (const shopper of shoppers) {
        expect(text).not.toContain(shopper.id);
        expect(text).not.toContain(shopper.email);
      }
      expect(text).not.toMatch(/userId/);
    });
  });

  describe('GET /vendor-api/analytics', () => {
    it('refuses a missing, malformed, unknown or misplaced key the same way', async () => {
      const refused = [
        await ctx.http().get(BY_KEY).expect(401),
        await ctx.http().get(BY_KEY).set('X-Api-Key', 'srd_short').expect(401),
        await ctx
          .http()
          .get(BY_KEY)
          .set('X-Api-Key', `srd_${'a'.repeat(43)}`)
          .expect(401),
        await ctx
          .http()
          .get(BY_KEY)
          .set('Authorization', `Bearer srd_${'a'.repeat(43)}`)
          .expect(401),
      ];
      for (const res of refused) expect(res.body.error.code).toBe('INVALID_API_KEY');
    });

    it('serves the same aggregates as the sign-in route, and stops when the key is revoked', async () => {
      const made = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const key = made.body.data.apiKey as string;

      const viaKey = await ctx
        .http()
        .get(`${BY_KEY}?period=${period}`)
        .set('X-Api-Key', key)
        .expect(200);
      const viaLogin = await ctx
        .http()
        .get(`${ANALYTICS}?period=${period}`)
        .set(bearer(admin))
        .expect(200);
      expect(viaKey.body.data).toEqual(viaLogin.body.data);
      expect(viaKey.headers['cache-control']).toBe('no-store');
      await ctx.http().get(`${BY_KEY}?period=2026-13`).set('X-Api-Key', key).expect(400);

      await ctx.http().delete(API_KEYS).set(bearer(admin)).expect(204);
      const revoked = await ctx.http().get(BY_KEY).set('X-Api-Key', key).expect(401);
      expect(revoked.body.error.code).toBe('INVALID_API_KEY');
    });

    it('refuses a key whose vendor was deactivated with VENDOR_INACTIVE', async () => {
      const made = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const key = made.body.data.apiKey as string;
      await ctx.prisma.vendor.update({ where: { id: vendorId }, data: { isActive: false } });
      const res = await ctx.http().get(BY_KEY).set('X-Api-Key', key).expect(403);
      expect(res.body.error.code).toBe('VENDOR_INACTIVE');
      await ctx.prisma.vendor.update({ where: { id: vendorId }, data: { isActive: true } });
    });
  });
});
