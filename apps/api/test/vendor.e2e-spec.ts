import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../src/infrastructure/storage/storage.service';
import { bearer, createAuditApp, type AuditApp, type AuditUser } from './support/audit-app';

/**
 * Vendor accounts (BL-056): register, the role-checked profile and the API key that is shown once and
 * stored hashed. Runs against the real app, Postgres and Redis (docker compose up -d postgres redis).
 */
const DOMAIN = '@e2e-vendor.test';
const API = '/api/v1';
const REGISTER = `${API}/vendors/register`;
const ME = `${API}/vendors/me`;
const API_KEYS = `${API}/vendors/me/api-keys`;

describe('Vendors (e2e)', () => {
  let ctx: AuditApp;
  let seq = 0;

  const vendorBody = (name = 'Atelier Nine'): { name: string; contactEmail: string } => ({
    name,
    contactEmail: `hello${++seq}${DOMAIN}`,
  });
  const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

  /** A consumer whose email is verified, as vendor registration requires. */
  async function verifiedUser(label = 'u'): Promise<AuditUser> {
    const user = await ctx.newUser(label);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    return user;
  }

  /** A verified consumer who has registered a vendor: its admin. */
  async function vendorAdmin(name?: string): Promise<AuditUser> {
    const user = await verifiedUser('admin');
    await ctx.http().post(REGISTER).set(bearer(user)).send(vendorBody(name)).expect(201);
    return user;
  }

  const storedKeyHash = async (userId: string): Promise<string | null> => {
    const member = await ctx.prisma.vendorMember.findUniqueOrThrow({
      where: { userId },
      select: { vendor: { select: { apiKeyHash: true } } },
    });
    return member.vendor.apiKeyHash;
  };

  beforeAll(async () => {
    ctx = await createAuditApp(DOMAIN);
  });

  afterAll(async () => {
    await ctx?.prisma.vendor.deleteMany({ where: { contactEmail: { contains: DOMAIN } } });
    await ctx?.cleanup();
    await ctx?.close();
  });

  describe('POST /vendors/register', () => {
    it('refuses an unverified email and creates nothing', async () => {
      const user = await ctx.newUser('unverified');
      const body = vendorBody();
      const res = await ctx.http().post(REGISTER).set(bearer(user)).send(body).expect(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(await ctx.prisma.vendor.count({ where: { contactEmail: body.contactEmail } })).toBe(0);
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.role).toBe('CONSUMER');
    });

    it('makes the caller the admin of a new vendor, and the role applies to the same token', async () => {
      const user = await verifiedUser();
      const body = vendorBody('Atelier Nine');
      const res = await ctx.http().post(REGISTER).set(bearer(user)).send(body).expect(201);

      expect(res.body.data).toMatchObject({
        name: 'Atelier Nine',
        contactEmail: body.contactEmail,
        logoUrl: null,
        websiteUrl: null,
        isVerified: false,
        isActive: true,
      });
      expect(res.body.data.slug).toMatch(/^atelier-nine(-[0-9a-f]{6})?$/);
      expect(res.body.data.apiKeyCreatedAt).toBeNull();
      expect(Object.keys(res.body.data).sort()).toEqual([
        'apiKeyCreatedAt',
        'contactEmail',
        'id',
        'isActive',
        'isVerified',
        'logoUrl',
        'name',
        'slug',
        'websiteUrl',
      ]);

      const row = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { role: true, vendorMembership: { select: { role: true, vendorId: true } } },
      });
      expect(row.role).toBe('VENDOR_ADMIN');
      expect(row.vendorMembership).toEqual({ role: 'VENDOR_ADMIN', vendorId: res.body.data.id });

      // The access token was minted while the account was still a consumer, and now reaches the
      // role-checked route: the role is read from the row on every request.
      await ctx.http().get(ME).set(bearer(user)).expect(200);
    });

    it('refuses a second registration from the same account and keeps one vendor', async () => {
      const user = await vendorAdmin();
      const res = await ctx
        .http()
        .post(REGISTER)
        .set(bearer(user))
        .send(vendorBody('Second Try'))
        .expect(409);
      expect(res.body.error.code).toBe('VENDOR_ALREADY_REGISTERED');
      expect(await ctx.prisma.vendorMember.count({ where: { userId: user.id } })).toBe(1);
    });

    it('refuses an account that is not a plain consumer', async () => {
      const user = await verifiedUser();
      await ctx.prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
      const body = vendorBody();
      const res = await ctx.http().post(REGISTER).set(bearer(user)).send(body).expect(409);
      expect(res.body.error.code).toBe('VENDOR_ALREADY_REGISTERED');
      expect(await ctx.prisma.vendor.count({ where: { contactEmail: body.contactEmail } })).toBe(0);
    });

    it('lets exactly one of two parallel registrations from one account through', async () => {
      const user = await verifiedUser();
      const [first, second] = await Promise.all([
        ctx.http().post(REGISTER).set(bearer(user)).send(vendorBody('Parallel One')),
        ctx.http().post(REGISTER).set(bearer(user)).send(vendorBody('Parallel Two')),
      ]);
      expect([first.status, second.status].sort()).toEqual([201, 409]);
      expect(await ctx.prisma.vendorMember.count({ where: { userId: user.id } })).toBe(1);
      const owned = await ctx.prisma.vendor.count({
        where: { members: { some: { userId: user.id } } },
      });
      expect(owned).toBe(1);
    });

    it('gives two vendors with the same name their own slug', async () => {
      const a = await verifiedUser();
      const b = await verifiedUser();
      const first = await ctx
        .http()
        .post(REGISTER)
        .set(bearer(a))
        .send(vendorBody('Same Name'))
        .expect(201);
      const second = await ctx
        .http()
        .post(REGISTER)
        .set(bearer(b))
        .send(vendorBody('Same Name'))
        .expect(201);
      expect(first.body.data.slug).not.toBe(second.body.data.slug);
      expect(second.body.data.slug).toMatch(/^same-name(-[0-9a-f]{6})?$/);
    });

    it.each([
      ['a verification flag', { isVerified: true }],
      ['a vendor id', { vendorId: 'someone-elses' }],
      ['an api key hash', { apiKeyHash: 'x'.repeat(64) }],
      ['a plain-http website', { websiteUrl: 'http://example.com' }],
      ['a website with credentials in it', { websiteUrl: 'https://good.com@evil.com' }],
    ])('rejects %s with 400 and creates nothing', async (_label, extra) => {
      const user = await verifiedUser();
      const body = vendorBody();
      const res = await ctx
        .http()
        .post(REGISTER)
        .set(bearer(user))
        .send({ ...body, ...extra })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await ctx.prisma.vendor.count({ where: { contactEmail: body.contactEmail } })).toBe(0);
    });
  });

  describe('GET /vendors/me', () => {
    it('refuses a consumer with 403', async () => {
      const user = await verifiedUser();
      const res = await ctx.http().get(ME).set(bearer(user)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it("returns the admin's own vendor", async () => {
      const user = await vendorAdmin('Profile Vendor');
      const res = await ctx.http().get(ME).set(bearer(user)).expect(200);
      expect(res.body.data).toMatchObject({ name: 'Profile Vendor', isActive: true });
    });

    it('answers a vendor member too, but only with their own vendor', async () => {
      const admin = await vendorAdmin('Member Vendor');
      const adminVendorId = (await ctx.http().get(ME).set(bearer(admin)).expect(200)).body.data.id;
      const member = await verifiedUser('member');
      await ctx.prisma.$transaction([
        ctx.prisma.user.update({ where: { id: member.id }, data: { role: 'VENDOR_MEMBER' } }),
        ctx.prisma.vendorMember.create({
          data: { userId: member.id, vendorId: adminVendorId, role: 'VENDOR_MEMBER' },
        }),
      ]);
      const res = await ctx.http().get(ME).set(bearer(member)).expect(200);
      expect(res.body.data.id).toBe(adminVendorId);
    });

    it('answers 404 VENDOR_NOT_FOUND for a vendor role with no vendor behind it', async () => {
      const user = await verifiedUser();
      await ctx.prisma.user.update({ where: { id: user.id }, data: { role: 'VENDOR_MEMBER' } });
      const res = await ctx.http().get(ME).set(bearer(user)).expect(404);
      expect(res.body.error.code).toBe('VENDOR_NOT_FOUND');
    });
  });

  describe('POST /vendors/me/api-keys', () => {
    it('refuses a consumer and a plain vendor member with 403, and stores no key', async () => {
      const consumer = await verifiedUser();
      await ctx.http().post(API_KEYS).set(bearer(consumer)).expect(403);

      const admin = await vendorAdmin('Key Vendor');
      const vendorId = (await ctx.http().get(ME).set(bearer(admin)).expect(200)).body.data.id;
      const member = await verifiedUser('member');
      await ctx.prisma.$transaction([
        ctx.prisma.user.update({ where: { id: member.id }, data: { role: 'VENDOR_MEMBER' } }),
        ctx.prisma.vendorMember.create({
          data: { userId: member.id, vendorId, role: 'VENDOR_MEMBER' },
        }),
      ]);
      await ctx.http().post(API_KEYS).set(bearer(member)).expect(403);
      expect(await storedKeyHash(admin.id)).toBeNull();
    });

    it('shows the key once, stores only its hash and keeps it out of every cache', async () => {
      const admin = await vendorAdmin();
      const res = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);

      const { apiKey, createdAt } = res.body.data as { apiKey: string; createdAt: string };
      expect(apiKey).toMatch(/^srd_[A-Za-z0-9_-]{43}$/);
      expect(new Date(createdAt).toISOString()).toBe(createdAt);
      expect(res.headers['cache-control']).toBe('no-store');
      // The profile reports the same creation time, so the portal can show the key's age.
      const profile = await ctx.http().get(ME).set(bearer(admin)).expect(200);
      expect(profile.body.data.apiKeyCreatedAt).toBe(createdAt);

      const hash = await storedKeyHash(admin.id);
      expect(hash).toBe(sha256(apiKey));
      const stored = await ctx.prisma.vendor.findFirstOrThrow({
        where: { members: { some: { userId: admin.id } } },
      });
      expect(JSON.stringify(stored)).not.toContain(apiKey);
    });

    it('never returns the key or its hash again', async () => {
      const admin = await vendorAdmin();
      const minted = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const { apiKey } = minted.body.data as { apiKey: string };
      const hash = sha256(apiKey);

      const profile = await ctx.http().get(ME).set(bearer(admin)).expect(200);
      const text = JSON.stringify(profile.body);
      expect(text).not.toContain(apiKey);
      expect(text).not.toContain(hash);
      // Only the key's age is shown (BL-141), never the key or its hash.
      const keyFields = Object.keys(profile.body.data).filter((k) =>
        k.toLowerCase().includes('apikey'),
      );
      expect(keyFields).toEqual(['apiKeyCreatedAt']);
    });

    it('replaces the previous key: the old hash is gone', async () => {
      const admin = await vendorAdmin();
      const first = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const second = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);

      expect(second.body.data.apiKey).not.toBe(first.body.data.apiKey);
      expect(await storedKeyHash(admin.id)).toBe(sha256(second.body.data.apiKey));
      const oldHolders = await ctx.prisma.vendor.count({
        where: { apiKeyHash: sha256(first.body.data.apiKey) },
      });
      expect(oldHolders).toBe(0);
    });

    it('refuses a deactivated vendor with 403 VENDOR_INACTIVE and leaves the stored key alone', async () => {
      const admin = await vendorAdmin();
      await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const before = await storedKeyHash(admin.id);
      await ctx.prisma.vendor.updateMany({
        where: { members: { some: { userId: admin.id } } },
        data: { isActive: false },
      });

      const res = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(403);
      expect(res.body.error.code).toBe('VENDOR_INACTIVE');
      expect(await storedKeyHash(admin.id)).toBe(before);
    });
  });

  describe('DELETE /vendors/me/api-keys (BL-141)', () => {
    it('revokes the key: no hash is stored and the profile says there is no key', async () => {
      const admin = await vendorAdmin();
      const minted = await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);

      const res = await ctx.http().delete(API_KEYS).set(bearer(admin)).expect(204);
      expect(res.text).toBe('');

      expect(await storedKeyHash(admin.id)).toBeNull();
      const holders = await ctx.prisma.vendor.count({
        where: { apiKeyHash: sha256(minted.body.data.apiKey) },
      });
      expect(holders).toBe(0);
      const profile = await ctx.http().get(ME).set(bearer(admin)).expect(200);
      expect(profile.body.data.apiKeyCreatedAt).toBeNull();
    });

    it('keeps the key and its creation time together: one without the other is refused', async () => {
      const admin = await vendorAdmin();
      const where = { members: { some: { userId: admin.id } } };
      const vendorRow = await ctx.prisma.vendor.findFirstOrThrow({ where, select: { id: true } });

      await expect(
        ctx.prisma.vendor.update({
          where: { id: vendorRow.id },
          data: { apiKeyHash: 'f'.repeat(64) },
        }),
      ).rejects.toThrow();
      await expect(
        ctx.prisma.vendor.update({
          where: { id: vendorRow.id },
          data: { apiKeyCreatedAt: new Date() },
        }),
      ).rejects.toThrow();
    });

    it('is idempotent: revoking when there is no key is still 204', async () => {
      const admin = await vendorAdmin();
      await ctx.http().delete(API_KEYS).set(bearer(admin)).expect(204);
      await ctx.http().delete(API_KEYS).set(bearer(admin)).expect(204);
      expect(await storedKeyHash(admin.id)).toBeNull();
    });

    it('refuses a consumer and a plain vendor member with 403 and keeps the key', async () => {
      const admin = await vendorAdmin('Revoke Vendor');
      await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      const before = await storedKeyHash(admin.id);
      const vendorId = (await ctx.http().get(ME).set(bearer(admin)).expect(200)).body.data.id;
      const member = await verifiedUser('member');
      await ctx.prisma.$transaction([
        ctx.prisma.user.update({ where: { id: member.id }, data: { role: 'VENDOR_MEMBER' } }),
        ctx.prisma.vendorMember.create({
          data: { userId: member.id, vendorId, role: 'VENDOR_MEMBER' },
        }),
      ]);
      const consumer = await verifiedUser();

      await ctx.http().delete(API_KEYS).set(bearer(member)).expect(403);
      await ctx.http().delete(API_KEYS).set(bearer(consumer)).expect(403);
      expect(await storedKeyHash(admin.id)).toBe(before);
    });

    it('lets a deactivated vendor revoke its key, so a leaked key can always be stopped', async () => {
      const admin = await vendorAdmin();
      await ctx.http().post(API_KEYS).set(bearer(admin)).expect(201);
      await ctx.prisma.vendor.updateMany({
        where: { members: { some: { userId: admin.id } } },
        data: { isActive: false },
      });

      await ctx.http().delete(API_KEYS).set(bearer(admin)).expect(204);
      expect(await storedKeyHash(admin.id)).toBeNull();
    });
  });

  describe('/vendors/me/catalog (BL-057)', () => {
    const CATALOG = `${API}/vendors/me/catalog`;
    let photo: Buffer;

    beforeAll(async () => {
      photo = await sharp({
        create: { width: 400, height: 400, channels: 3, background: { r: 200, g: 180, b: 150 } },
      })
        .jpeg()
        .toBuffer();
    });

    /** Adds an item the way the portal does: multipart fields plus the photo in `image`. */
    async function addItem(
      user: AuditUser,
      fields: Record<string, string | string[]> = {},
    ): Promise<Record<string, unknown>> {
      const req = ctx.http().post(CATALOG).set(bearer(user));
      const all: Record<string, string | string[]> = {
        name: 'Linen shirt',
        category: 'TOP',
        price: '49.9',
        productUrl: 'https://shop.example/linen',
        availableSizes: ['S', 'M'],
        ...fields,
      };
      for (const [key, value] of Object.entries(all)) {
        for (const entry of Array.isArray(value) ? value : [value]) req.field(key, entry);
      }
      const res = await req.attach('image', photo, 'shirt.jpg');
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body.data as Record<string, unknown>;
    }

    it('adds an item from multipart fields, stores the photo key and returns only a signed URL', async () => {
      const admin = await vendorAdmin('Catalog Vendor');
      const vendorId = (await ctx.http().get(ME).set(bearer(admin)).expect(200)).body.data.id;

      const item = await addItem(admin, { inStock: 'false', estimatedDeliveryDays: '5' });

      expect(item).toMatchObject({
        name: 'Linen shirt',
        price: '49.90',
        currency: 'USD',
        availableSizes: ['S', 'M'],
        inStock: false,
        estimatedDeliveryDays: 5,
        isActive: true,
        thumbnailUrl: null,
        has3dAsset: false,
      });
      // Only a short-lived signed URL leaves the server: no field carries the bare R2 key.
      expect(item.imageUrl).toMatch(/X-Amz-Signature=/);
      expect(item).not.toHaveProperty('imageKey');
      const row = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });
      expect(row.vendorId).toBe(vendorId);
      expect(row.imageKey).toMatch(
        new RegExp(`^vendors/${vendorId}/catalog/${row.id}/original\\.`),
      );
      expect(String(item.imageUrl)).toContain(row.imageKey);
      expect(item).not.toHaveProperty('vendorId');
    });

    it('refuses an item without a photo and creates no row', async () => {
      const admin = await vendorAdmin();
      await ctx
        .http()
        .post(CATALOG)
        .set(bearer(admin))
        .field('name', 'No photo')
        .field('category', 'TOP')
        .field('price', '10.00')
        .field('productUrl', 'https://shop.example/x')
        .expect(400);
      // Scoped to this vendor: other suites create and delete catalog rows in parallel.
      const ownItems = await ctx.prisma.catalogItem.count({
        where: { vendor: { members: { some: { userId: admin.id } } } },
      });
      expect(ownItems).toBe(0);
    });

    it('refuses a consumer with 403', async () => {
      const consumer = await verifiedUser();
      await ctx.http().get(CATALOG).set(bearer(consumer)).expect(403);
    });

    it('lists only the caller’s items, paginated', async () => {
      const admin = await vendorAdmin();
      const other = await vendorAdmin();
      const mine = await addItem(admin);
      await addItem(other);

      const res = await ctx.http().get(`${CATALOG}?pageSize=10`).set(bearer(admin)).expect(200);

      expect(res.body.data.map((item: { id: string }) => item.id)).toEqual([mine.id]);
      expect(res.body.meta.pagination).toMatchObject({ page: 1, pageSize: 10, total: 1 });
    });

    it('answers 404 for another vendor’s item on every route and leaves it untouched', async () => {
      const owner = await vendorAdmin();
      const intruder = await vendorAdmin();
      const item = await addItem(owner);
      const url = `${CATALOG}/${String(item.id)}`;

      for (const res of [
        await ctx.http().get(url).set(bearer(intruder)),
        await ctx.http().patch(url).set(bearer(intruder)).send({ inStock: false }),
        await ctx
          .http()
          .put(url)
          .set(bearer(intruder))
          .field('name', 'Taken')
          .field('category', 'TOP')
          .field('price', '1.00')
          .field('productUrl', 'https://shop.example/x'),
        await ctx.http().delete(url).set(bearer(intruder)),
      ]) {
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('CATALOG_ITEM_NOT_FOUND');
      }
      const row = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });
      expect(row).toMatchObject({ name: 'Linen shirt', inStock: true });
    });

    it('patches only the fields sent and refuses an empty patch', async () => {
      const admin = await vendorAdmin();
      const item = await addItem(admin, { description: 'Soft' });
      const url = `${CATALOG}/${String(item.id)}`;

      const res = await ctx
        .http()
        .patch(url)
        .set(bearer(admin))
        .send({ price: '39.5' })
        .expect(200);
      expect(res.body.data).toMatchObject({ price: '39.50', description: 'Soft', inStock: true });

      await ctx.http().patch(url).set(bearer(admin)).send({}).expect(400);
      await ctx.http().patch(url).set(bearer(admin)).send({ generate3d: true }).expect(400);
    });

    it('replaces every field on PUT, resetting what is left out, and keeps the photo', async () => {
      const admin = await vendorAdmin();
      const item = await addItem(admin, { description: 'Soft', inStock: 'false' });
      const before = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });

      const res = await ctx
        .http()
        .put(`${CATALOG}/${String(item.id)}`)
        .set(bearer(admin))
        .field('name', 'Linen shirt v2')
        .field('category', 'TOP')
        .field('price', '45.00')
        .field('productUrl', 'https://shop.example/linen')
        .expect(200);

      expect(res.body.data).toMatchObject({
        name: 'Linen shirt v2',
        description: null,
        inStock: true,
        availableSizes: [],
      });
      const after = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });
      expect(after.imageKey).toBe(before.imageKey);
    });

    it('replaces the photo on PUT: a new format gets a new key', async () => {
      const admin = await vendorAdmin();
      const item = await addItem(admin);
      const before = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });
      const png = await sharp({
        create: {
          width: 400,
          height: 400,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0.5 },
        },
      })
        .png()
        .toBuffer();
      const deleteObject = vi.spyOn(ctx.app.get(StorageService), 'deleteObject');

      let deleted: unknown[][] = [];
      try {
        await ctx
          .http()
          .put(`${CATALOG}/${String(item.id)}`)
          .set(bearer(admin))
          .field('name', 'Linen shirt')
          .field('category', 'TOP')
          .field('price', '49.90')
          .field('productUrl', 'https://shop.example/linen')
          .attach('image', png, 'shirt.png')
          .expect(200);
      } finally {
        deleted = [...deleteObject.mock.calls];
        deleteObject.mockRestore();
      }

      const after = await ctx.prisma.catalogItem.findUniqueOrThrow({
        where: { id: String(item.id) },
      });
      expect(before.imageKey).toMatch(/\/original\.jpg$/);
      expect(after.imageKey).toBe(before.imageKey.replace(/\.jpg$/, '.png'));
      // The replaced JPEG is removed from R2; the PNG the row now points at is kept.
      expect(deleted).toEqual([[before.imageKey]]);
    });

    it('refuses a photo that is not usable and leaves no row', async () => {
      const admin = await vendorAdmin();
      const tiny = await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 1, g: 2, b: 3 } },
      })
        .jpeg()
        .toBuffer();

      const res = await ctx
        .http()
        .post(CATALOG)
        .set(bearer(admin))
        .field('name', 'Too small')
        .field('category', 'TOP')
        .field('price', '10.00')
        .field('productUrl', 'https://shop.example/x')
        .attach('image', tiny, 'tiny.jpg')
        .expect(400);

      expect(res.body.error.code).toBe('FILE_INVALID_TYPE');
      const ownItems = await ctx.prisma.catalogItem.count({
        where: { vendor: { members: { some: { userId: admin.id } } } },
      });
      expect(ownItems).toBe(0);
    });

    it('deletes an item with 204', async () => {
      const admin = await vendorAdmin();
      const item = await addItem(admin);

      await ctx
        .http()
        .delete(`${CATALOG}/${String(item.id)}`)
        .set(bearer(admin))
        .expect(204);

      expect(await ctx.prisma.catalogItem.count({ where: { id: String(item.id) } })).toBe(0);
    });

    it('refuses changes from a deactivated vendor but still lists', async () => {
      const admin = await vendorAdmin();
      await addItem(admin);
      await ctx.prisma.vendor.updateMany({
        where: { members: { some: { userId: admin.id } } },
        data: { isActive: false },
      });

      const res = await ctx
        .http()
        .post(CATALOG)
        .set(bearer(admin))
        .field('name', 'Late')
        .field('category', 'TOP')
        .field('price', '1.00')
        .field('productUrl', 'https://shop.example/x')
        .attach('image', photo, 'shirt.jpg')
        .expect(403);
      expect(res.body.error.code).toBe('VENDOR_INACTIVE');
      await ctx.http().get(CATALOG).set(bearer(admin)).expect(200);
    });
  });
});
