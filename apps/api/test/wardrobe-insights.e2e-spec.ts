import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import {
  wardrobeAnalysisResponseSchema,
  type GarmentCategory,
  type GarmentStatus,
  type GarmentStyle,
} from '@serendeva/types';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-wardrobe-insights.test';
const LIST = '/api/v1/wardrobe/garments';
const ANALYSIS = '/api/v1/wardrobe/analysis';
const DAY_MS = 24 * 60 * 60 * 1000;

interface User {
  id: string;
  token: string;
}

interface SeedGarment {
  id?: string;
  name?: string | null;
  status?: GarmentStatus;
  category?: GarmentCategory | null;
  style?: GarmentStyle | null;
  wearCount?: number;
  lastWornAt?: Date | null;
  isFavorite?: boolean;
  createdAt?: Date;
  withImages?: boolean;
}

interface ListedGarment {
  id: string;
  name: string | null;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Wardrobe search, sort and analysis (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;
  // Garment ids are chosen by the tests (so the tie-break order is known) and must not collide with
  // other e2e files sharing the database.
  const run = crypto.randomBytes(4).toString('hex');

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (u: User): { Authorization: string } => ({ Authorization: `Bearer ${u.token}` });
  const list = (u: User, query: Record<string, string | number> = {}): request.Test =>
    http().get(LIST).query(query).set(bearer(u));
  const analysis = (u: User): request.Test => http().get(ANALYSIS).set(bearer(u));
  const ids = (res: request.Response): string[] =>
    (res.body.data as ListedGarment[]).map((g) => g.id);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Register is throttled to a handful per minute; this suite registers more users than that.
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      // A real S3Client so URL signing is real (it signs locally); only the network call is stubbed.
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
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterEach(async () => {
    vi.useRealTimers();
    // Garments go with their user (ON DELETE CASCADE).
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  async function newUser(): Promise<User> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id, token: res.body.data.accessToken as string };
  }

  /** A READY garment unless told otherwise; returns its id. */
  async function seed(user: User, g: SeedGarment = {}): Promise<string> {
    const id = g.id ?? `${run}-${++seq}`;
    await prisma.garment.create({
      data: {
        id,
        userId: user.id,
        status: g.status ?? 'READY',
        name: g.name === undefined ? `Garment ${id}` : g.name,
        category: g.category ?? null,
        style: g.style ?? null,
        wearCount: g.wearCount ?? 0,
        lastWornAt: g.lastWornAt ?? null,
        isFavorite: g.isFavorite ?? false,
        ...(g.createdAt && { createdAt: g.createdAt }),
        originalImageKey: `users/${user.id}/garments/${id}/original`,
        ...(g.withImages && {
          processedImageKey: `users/${user.id}/garments/${id}/processed`,
          thumbnailKey: `users/${user.id}/garments/${id}/thumb`,
        }),
      },
    });
    return id;
  }

  describe('GET /wardrobe/garments search', () => {
    it('matches a substring of the name', async () => {
      const me = await newUser();
      const blue = await seed(me, { name: 'Blue Oxford Shirt' });
      await seed(me, { name: 'Black Jeans' });

      const res = await list(me, { search: 'oxford' }).expect(200);

      expect(ids(res)).toEqual([blue]);
      expect(res.body.meta.pagination.total).toBe(1);
    });

    it('ignores case in the term and in the name', async () => {
      const me = await newUser();
      const a = await seed(me, { name: 'Blue Oxford Shirt' });
      const b = await seed(me, { name: 'OXFORD brogues' });
      await seed(me, { name: 'Black Jeans' });

      const res = await list(me, { search: 'OxFoRd', sort: 'name', order: 'asc' }).expect(200);

      expect([...ids(res)].sort()).toEqual([a, b].sort());
    });

    it('returns an empty page, not an error, when nothing matches', async () => {
      const me = await newUser();
      await seed(me, { name: 'Black Jeans' });

      const res = await list(me, { search: 'zzz' }).expect(200);

      expect(res.body.data).toEqual([]);
      expect(res.body.meta.pagination.total).toBe(0);
    });

    it('trims the term', async () => {
      const me = await newUser();
      const jeans = await seed(me, { name: 'Black Jeans' });

      const res = await list(me, { search: '  jeans  ' }).expect(200);

      expect(ids(res)).toEqual([jeans]);
    });

    it('matches % and _ literally instead of as wildcards', async () => {
      const me = await newUser();
      const sale = await seed(me, { name: '50% off tee' });
      const snake = await seed(me, { name: 'my_shirt' });
      await seed(me, { name: '5000 off tee' });
      await seed(me, { name: 'myXshirt' });
      const slash = await seed(me, { name: 'back\\slash' });

      expect(ids(await list(me, { search: '%' }).expect(200))).toEqual([sale]);
      expect(ids(await list(me, { search: '50% off' }).expect(200))).toEqual([sale]);
      expect(ids(await list(me, { search: '_' }).expect(200))).toEqual([snake]);
      expect(ids(await list(me, { search: 'y_s' }).expect(200))).toEqual([snake]);
      expect(ids(await list(me, { search: '\\' }).expect(200))).toEqual([slash]);
    });

    it('does not read quotes, dashes or semicolons as anything but text', async () => {
      const me = await newUser();
      const odd = await seed(me, { name: `x'; DROP TABLE garments;--` });
      await seed(me, { name: 'Plain' });

      const res = await list(me, { search: `'; DROP TABLE garments;--` }).expect(200);

      expect(ids(res)).toEqual([odd]);
      expect(await prisma.garment.count({ where: { userId: me.id } })).toBe(2);
    });

    it('never matches a garment without a name', async () => {
      const me = await newUser();
      await seed(me, { name: null });
      const named = await seed(me, { name: 'Named' });

      expect(ids(await list(me, { search: 'n' }).expect(200))).toEqual([named]);
    });

    it('never returns another user’s garments, however well they match', async () => {
      const me = await newUser();
      const other = await newUser();
      await seed(other, { name: 'Secret Shirt' });
      const mine = await seed(me, { name: 'My Shirt' });

      const res = await list(me, { search: 'shirt' }).expect(200);

      expect(ids(res)).toEqual([mine]);
      expect(res.body.meta.pagination.total).toBe(1);
    });

    it('combines with the other filters and with paging', async () => {
      const me = await newUser();
      const top1 = await seed(me, { name: 'Linen A', category: 'TOP' });
      const top2 = await seed(me, { name: 'Linen B', category: 'TOP' });
      await seed(me, { name: 'Linen C', category: 'BOTTOM' });

      const page1 = await list(me, {
        search: 'linen',
        category: 'TOP',
        sort: 'name',
        order: 'asc',
        pageSize: 1,
      }).expect(200);
      const page2 = await list(me, {
        search: 'linen',
        category: 'TOP',
        sort: 'name',
        order: 'asc',
        pageSize: 1,
        page: 2,
      }).expect(200);

      expect(ids(page1)).toEqual([top1]);
      expect(ids(page2)).toEqual([top2]);
      expect(page1.body.meta.pagination).toMatchObject({ total: 2, totalPages: 2 });
    });

    it.each([
      ['empty', ''],
      ['whitespace only', '   '],
      ['too long', 'a'.repeat(61)],
      ['containing a NUL byte', 'a\u0000b'],
    ])('rejects a search that is %s with 400', async (_label, search) => {
      const me = await newUser();
      const res = await http()
        .get(`${LIST}?search=${encodeURIComponent(search)}`)
        .set(bearer(me));
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('accepts a term of exactly 60 characters', async () => {
      const me = await newUser();
      await list(me, { search: 'a'.repeat(60) }).expect(200);
    });

    it('rejects a repeated search parameter', async () => {
      const me = await newUser();
      await http().get(`${LIST}?search=a&search=b`).set(bearer(me)).expect(400);
    });
  });

  describe('GET /wardrobe/garments sort', () => {
    it('rejects an unknown sort key', async () => {
      const me = await newUser();
      await list(me, { sort: 'price' }).expect(400);
    });

    it('lists newest first by default', async () => {
      const me = await newUser();
      const old = await seed(me, { createdAt: new Date('2026-01-01T00:00:00Z') });
      const mid = await seed(me, { createdAt: new Date('2026-02-01T00:00:00Z') });
      const fresh = await seed(me, { createdAt: new Date('2026-03-01T00:00:00Z') });

      expect(ids(await list(me).expect(200))).toEqual([fresh, mid, old]);
    });

    it.each([
      ['asc', [0, 1, 2]],
      ['desc', [2, 1, 0]],
    ] as const)('sorts by createdAt %s', async (order, expected) => {
      const me = await newUser();
      const made = [
        await seed(me, { createdAt: new Date('2026-01-01T00:00:00Z') }),
        await seed(me, { createdAt: new Date('2026-02-01T00:00:00Z') }),
        await seed(me, { createdAt: new Date('2026-03-01T00:00:00Z') }),
      ];
      const res = await list(me, { sort: 'createdAt', order }).expect(200);
      expect(ids(res)).toEqual(expected.map((i) => made[i]));
    });

    it.each([
      ['asc', [0, 1, 2]],
      ['desc', [2, 1, 0]],
    ] as const)('sorts by wearCount %s', async (order, expected) => {
      const me = await newUser();
      const made = [
        await seed(me, { wearCount: 0 }),
        await seed(me, { wearCount: 4 }),
        await seed(me, { wearCount: 9 }),
      ];
      const res = await list(me, { sort: 'wearCount', order }).expect(200);
      expect(ids(res)).toEqual(expected.map((i) => made[i]));
    });

    it.each([
      ['asc', [0, 1, 2]],
      ['desc', [2, 1, 0]],
    ] as const)('sorts by name %s, unnamed garments always last', async (order, expected) => {
      const me = await newUser();
      const made = [
        await seed(me, { name: 'aaa' }),
        await seed(me, { name: 'bbb' }),
        await seed(me, { name: 'ccc' }),
      ];
      const unnamed = await seed(me, { name: null });
      const res = await list(me, { sort: 'name', order }).expect(200);
      expect(ids(res)).toEqual([...expected.map((i) => made[i]), unnamed]);
    });

    it('sorts by lastWornAt descending with never-worn garments last', async () => {
      const me = await newUser();
      const never = await seed(me, { lastWornAt: null });
      const older = await seed(me, { lastWornAt: new Date('2026-05-01T00:00:00Z') });
      const newer = await seed(me, { lastWornAt: new Date('2026-06-01T00:00:00Z') });

      const res = await list(me, { sort: 'lastWornAt', order: 'desc' }).expect(200);

      expect(ids(res)).toEqual([newer, older, never]);
    });

    it('sorts by lastWornAt ascending with never-worn garments first', async () => {
      const me = await newUser();
      const never = await seed(me, { lastWornAt: null });
      const older = await seed(me, { lastWornAt: new Date('2026-05-01T00:00:00Z') });
      const newer = await seed(me, { lastWornAt: new Date('2026-06-01T00:00:00Z') });

      const res = await list(me, { sort: 'lastWornAt', order: 'asc' }).expect(200);

      expect(ids(res)).toEqual([never, older, newer]);
    });

    it.each([
      ['createdAt', { createdAt: new Date('2026-01-01T00:00:00Z') }],
      ['wearCount', { wearCount: 3 }],
      ['name', { name: 'same' }],
      ['lastWornAt', { lastWornAt: new Date('2026-05-01T00:00:00Z') }],
      ['lastWornAt', { lastWornAt: null }],
    ] as const)(
      'orders rows tied on %s by id, so pages never repeat or skip a row',
      async (sort, tied) => {
        const me = await newUser();
        // Inserted out of id order, so insertion order cannot pass for the tie-break.
        const made = [`${run}-t5`, `${run}-t2`, `${run}-t4`, `${run}-t1`, `${run}-t3`];
        for (const id of made) await seed(me, { id, ...tied });
        const expected = [...made].sort();

        for (const order of ['asc', 'desc'] as const) {
          const seen: string[] = [];
          for (const page of [1, 2, 3]) {
            const res = await list(me, { sort, order, pageSize: 2, page }).expect(200);
            seen.push(...ids(res));
          }
          expect(seen, `sort=${sort} order=${order}`).toEqual(expected);
        }
      },
    );

    it('keeps tied rows in id order across pages when only some rows tie', async () => {
      const me = await newUser();
      const tops = [`${run}-p3`, `${run}-p1`, `${run}-p2`];
      for (const id of tops) await seed(me, { id, wearCount: 7 });
      const low = await seed(me, { id: `${run}-p0`, wearCount: 1 });
      const high = await seed(me, { id: `${run}-p9`, wearCount: 9 });

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        seen.push(...ids(await list(me, { sort: 'wearCount', order: 'desc', pageSize: 2, page })));
      }

      expect(seen).toEqual([high, ...[...tops].sort(), low]);
    });
  });

  describe('GET /wardrobe/analysis', () => {
    it('rejects unauthenticated calls', async () => {
      await http().get(ANALYSIS).expect(401);
    });

    it('answers zeros and empty collections for an empty closet', async () => {
      const me = await newUser();

      const res = await analysis(me).expect(200);

      expect(res.body).toEqual({
        success: true,
        data: {
          totalCount: 0,
          readyCount: 0,
          favoriteCount: 0,
          wornLast30Days: 0,
          neverWornCount: 0,
          unwornForDays30: 0,
          byCategory: {},
          byStyle: {},
          mostWorn: [],
          forgotten: [],
        },
      });
    });

    it('describes a mixed closet', async () => {
      const me = await newUser();
      const now = new Date();
      const daysAgo = (d: number): Date => new Date(now.getTime() - d * DAY_MS);
      const shirt = await seed(me, {
        name: 'Shirt',
        category: 'TOP',
        style: 'CASUAL',
        wearCount: 8,
        lastWornAt: daysAgo(2),
        isFavorite: true,
      });
      const jeans = await seed(me, {
        name: 'Jeans',
        category: 'BOTTOM',
        style: 'CASUAL',
        wearCount: 3,
        lastWornAt: daysAgo(10),
      });
      const coat = await seed(me, {
        name: 'Coat',
        category: 'OUTERWEAR',
        style: 'FORMAL',
        wearCount: 2,
        lastWornAt: daysAgo(90),
        isFavorite: true,
      });
      const hat = await seed(me, {
        name: 'Hat',
        category: 'ACCESSORY',
        wearCount: 0,
        createdAt: daysAgo(100),
      });
      const mystery = await seed(me, { name: 'Mystery', wearCount: 0, createdAt: daysAgo(50) });

      const res = await analysis(me).expect(200);
      const data = wardrobeAnalysisResponseSchema.parse(res.body.data);

      expect(data).toMatchObject({
        totalCount: 5,
        readyCount: 5,
        favoriteCount: 2,
        wornLast30Days: 2,
        neverWornCount: 2,
        unwornForDays30: 3,
        byCategory: { TOP: 1, BOTTOM: 1, OUTERWEAR: 1, ACCESSORY: 1, UNCATEGORIZED: 1 },
        byStyle: { CASUAL: 2, FORMAL: 1, UNSTYLED: 2 },
      });
      expect(data.wornLast30Days + data.unwornForDays30).toBe(data.readyCount);
      expect(data.mostWorn.map((g) => g.id)).toEqual([shirt, jeans, coat]);
      // Never-worn first (oldest first), then the longest-unworn.
      expect(data.forgotten.map((g) => g.id)).toEqual([hat, mystery, coat]);
    });

    it('breaks mostWorn ties by most recent wear, then id, and caps it at 5', async () => {
      const me = await newUser();
      const now = new Date();
      const daysAgo = (d: number): Date => new Date(now.getTime() - d * DAY_MS);
      const made: string[] = [];
      made.push(await seed(me, { id: `${run}-m9`, wearCount: 10, lastWornAt: daysAgo(5) }));
      made.push(await seed(me, { id: `${run}-m8`, wearCount: 5, lastWornAt: daysAgo(1) }));
      made.push(await seed(me, { id: `${run}-m7`, wearCount: 5, lastWornAt: daysAgo(3) }));
      // Same wearCount and same instant: the id decides.
      const same = daysAgo(3);
      made.push(await seed(me, { id: `${run}-m6b`, wearCount: 4, lastWornAt: same }));
      made.push(await seed(me, { id: `${run}-m6a`, wearCount: 4, lastWornAt: same }));
      await seed(me, { id: `${run}-m0`, wearCount: 1, lastWornAt: daysAgo(40) }); // sixth: cut off

      const res = await analysis(me).expect(200);

      expect(res.body.data.mostWorn.map((g: { id: string }) => g.id)).toEqual([
        `${run}-m9`,
        `${run}-m8`,
        `${run}-m7`,
        `${run}-m6a`,
        `${run}-m6b`,
      ]);
    });

    it('caps forgotten at 10, never-worn first by creation date', async () => {
      const me = await newUser();
      const now = new Date();
      for (let i = 0; i < 12; i++) {
        await seed(me, {
          id: `${run}-f${String(i).padStart(2, '0')}`,
          createdAt: new Date(now.getTime() - (100 - i) * DAY_MS),
        });
      }

      const res = await analysis(me).expect(200);

      expect(res.body.data.neverWornCount).toBe(12);
      expect(res.body.data.forgotten.map((g: { id: string }) => g.id)).toEqual(
        Array.from({ length: 10 }, (_, i) => `${run}-f${String(i).padStart(2, '0')}`),
      );
    });

    describe('the 30-day boundary', () => {
      it('counts 29 days as worn, exactly 30 days as worn, and 30 days plus a millisecond or 31 days as unworn', async () => {
        const me = await newUser();
        const now = new Date();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const at = (ms: number): Date => new Date(now.getTime() - ms);
        const d29 = await seed(me, { wearCount: 1, lastWornAt: at(29 * DAY_MS) });
        const d30 = await seed(me, { wearCount: 1, lastWornAt: at(30 * DAY_MS) });
        const d30ms = await seed(me, { wearCount: 1, lastWornAt: at(30 * DAY_MS + 1) });
        const d31 = await seed(me, { wearCount: 1, lastWornAt: at(31 * DAY_MS) });

        const res = await analysis(me).expect(200);

        expect(res.body.data).toMatchObject({
          readyCount: 4,
          wornLast30Days: 2,
          unwornForDays30: 2,
          neverWornCount: 0,
        });
        expect(res.body.data.forgotten.map((g: { id: string }) => g.id)).toEqual([d31, d30ms]);
        expect(res.body.data.mostWorn.map((g: { id: string }) => g.id)).toEqual([
          d29,
          d30,
          d30ms,
          d31,
        ]);
      });
    });

    it('counts garments that are not READY only in totalCount', async () => {
      const me = await newUser();
      await seed(me, { status: 'PROCESSING', category: 'TOP', isFavorite: true });
      await seed(me, { status: 'UPLOADING' });
      await seed(me, {
        status: 'FAILED',
        category: 'BOTTOM',
        style: 'CASUAL',
        wearCount: 9,
        lastWornAt: new Date(),
      });
      const ready = await seed(me, { category: 'TOP', wearCount: 0 });

      const res = await analysis(me).expect(200);

      expect(res.body.data).toMatchObject({
        totalCount: 4,
        readyCount: 1,
        favoriteCount: 0,
        wornLast30Days: 0,
        neverWornCount: 1,
        unwornForDays30: 1,
        byCategory: { TOP: 1 },
        byStyle: { UNSTYLED: 1 },
        mostWorn: [],
      });
      expect(res.body.data.forgotten.map((g: { id: string }) => g.id)).toEqual([ready]);
    });

    it('never counts or returns another user’s garments', async () => {
      const me = await newUser();
      const other = await newUser();
      for (let i = 0; i < 3; i++) {
        await seed(other, {
          category: 'TOP',
          style: 'SPORTY',
          wearCount: 50,
          lastWornAt: new Date(),
          isFavorite: true,
        });
      }
      const mine = await seed(me, { wearCount: 1, lastWornAt: new Date() });

      const res = await analysis(me).expect(200);

      expect(res.body.data).toMatchObject({
        totalCount: 1,
        readyCount: 1,
        favoriteCount: 0,
        byCategory: { UNCATEGORIZED: 1 },
        byStyle: { UNSTYLED: 1 },
      });
      expect(res.body.data.mostWorn.map((g: { id: string }) => g.id)).toEqual([mine]);
      expect(res.body.data.forgotten).toEqual([]);
    });

    it('returns signed image URLs on garments and never a storage key', async () => {
      const me = await newUser();
      const id = await seed(me, { wearCount: 2, lastWornAt: new Date(), withImages: true });
      const unworn = await seed(me, { withImages: true, createdAt: new Date('2026-01-01') });

      const res = await analysis(me).expect(200);

      const [worn] = res.body.data.mostWorn as Array<Record<string, unknown>>;
      const [forgotten] = res.body.data.forgotten as Array<Record<string, unknown>>;
      expect(worn?.id).toBe(id);
      expect(forgotten?.id).toBe(unworn);
      for (const g of [worn, forgotten]) {
        expect(g?.processedImageUrl).toEqual(
          expect.stringMatching(/^https?:\/\/.+X-Amz-Signature=/),
        );
        expect(g?.thumbnailUrl).toEqual(expect.stringMatching(/^https?:\/\/.+X-Amz-Signature=/));
      }
      const body = JSON.stringify(res.body);
      expect(body).not.toMatch(/ImageKey|thumbnailKey|users\/.+\/original/);
      expect(Object.keys(worn ?? {}).sort()).toEqual(
        [
          'category',
          'id',
          'isFavorite',
          'lastWornAt',
          'name',
          'primaryColor',
          'processedImageUrl',
          'status',
          'style',
          'thumbnailUrl',
          'wearCount',
        ].sort(),
      );
    });

    it('returns null image URLs for a garment without images', async () => {
      const me = await newUser();
      await seed(me, { wearCount: 1, lastWornAt: new Date() });

      const res = await analysis(me).expect(200);

      expect(res.body.data.mostWorn[0]).toMatchObject({
        processedImageUrl: null,
        thumbnailUrl: null,
      });
    });
  });
});
