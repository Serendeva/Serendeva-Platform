import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-savewear.test';

interface User {
  id: string;
  token: string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Outfit save and wear (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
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
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const auth = (u: User): { Authorization: string } => ({ Authorization: `Bearer ${u.token}` });

  async function newUser(): Promise<User> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id, token: res.body.data.accessToken as string };
  }

  async function seedOutfit(
    u: User,
    garmentIds?: string[],
  ): Promise<{ outfitId: string; garmentIds: string[] }> {
    let ids = garmentIds;
    if (!ids) {
      const categories = ['TOP', 'BOTTOM'] as const;
      ids = [];
      for (const category of categories) {
        const g = await prisma.garment.create({
          data: {
            userId: u.id,
            status: 'READY',
            category,
            originalImageKey: `users/${u.id}/o.jpg`,
          },
        });
        ids.push(g.id);
      }
    }
    const outfit = await prisma.outfit.create({
      data: {
        userId: u.id,
        isGenerated: true,
        isSaved: false,
        items: { create: ids.map((garmentId) => ({ garmentId, category: 'TOP' as const })) },
      },
    });
    return { outfitId: outfit.id, garmentIds: ids };
  }

  const wear = (u: User, outfitId: string, body: object = {}): request.Test =>
    http().post(`/api/v1/outfits/${outfitId}/wear`).set(auth(u)).send(body);

  const counters = async (ids: string[]): Promise<number[]> =>
    (await prisma.garment.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })).map(
      (g) => g.wearCount,
    );

  describe('save', () => {
    it('keeps a suggestion, and keeping it again changes nothing', async () => {
      const me = await newUser();
      const { outfitId } = await seedOutfit(me);

      const first = await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(me)).expect(200);
      const second = await http()
        .post(`/api/v1/outfits/${outfitId}/save`)
        .set(auth(me))
        .expect(200);

      expect(first.body.data).toMatchObject({ id: outfitId, isSaved: true, isGenerated: true });
      expect(second.body.data.isSaved).toBe(true);
    });

    describe('the 500-outfit allowance', () => {
      // Hand-made outfits (isGenerated false) count; unsaved suggestions do not.
      const fillAllowance = async (u: User, n: number): Promise<void> => {
        await prisma.outfit.createMany({
          data: Array.from({ length: n }, () => ({
            userId: u.id,
            isGenerated: false,
            isSaved: true,
          })),
        });
      };
      const isSaved = async (outfitId: string): Promise<boolean> =>
        (await prisma.outfit.findUniqueOrThrow({ where: { id: outfitId } })).isSaved;

      it('refuses to keep a suggestion at 500 outfits, 400 OUTFIT_LIMIT_EXCEEDED, and keeps nothing', async () => {
        const me = await newUser();
        await fillAllowance(me, 500);
        const { outfitId } = await seedOutfit(me);

        const res = await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(me)).expect(400);

        expect(res.body.error.code).toBe('OUTFIT_LIMIT_EXCEEDED');
        expect(await isSaved(outfitId)).toBe(false);
      });

      it('keeps a suggestion at 499, which fills the allowance, and then refuses the next one', async () => {
        const me = await newUser();
        await fillAllowance(me, 499);
        const first = await seedOutfit(me);
        const second = await seedOutfit(me);

        await http().post(`/api/v1/outfits/${first.outfitId}/save`).set(auth(me)).expect(200);
        await http().post(`/api/v1/outfits/${second.outfitId}/save`).set(auth(me)).expect(400);

        expect(await isSaved(first.outfitId)).toBe(true);
        expect(await isSaved(second.outfitId)).toBe(false);
      });

      it('still answers 200 for an outfit that was already kept, even over the allowance', async () => {
        const me = await newUser();
        const { outfitId } = await seedOutfit(me);
        await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(me)).expect(200);
        await fillAllowance(me, 500);

        await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(me)).expect(200);
      });

      it("does not count another user's outfits", async () => {
        const [me, other] = [await newUser(), await newUser()];
        await fillAllowance(other, 500);
        const { outfitId } = await seedOutfit(me);

        await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(me)).expect(200);
      });
    });

    it("404s, and changes nothing, for another user's or an unknown outfit", async () => {
      const [me, other] = [await newUser(), await newUser()];
      const { outfitId } = await seedOutfit(me);

      await http().post(`/api/v1/outfits/${outfitId}/save`).set(auth(other)).expect(404);
      await http().post('/api/v1/outfits/nope/save').set(auth(me)).expect(404);

      expect((await prisma.outfit.findUniqueOrThrow({ where: { id: outfitId } })).isSaved).toBe(
        false,
      );
    });
  });

  describe('wear', () => {
    it("records the wear and counts it once on each of the outfit's garments", async () => {
      const me = await newUser();
      const { outfitId, garmentIds } = await seedOutfit(me);

      const res = await wear(me, outfitId, { rating: 5, notes: 'great day' }).expect(201);

      expect(res.body.data).toMatchObject({ outfitId, rating: 5, notes: 'great day' });
      expect(await counters(garmentIds)).toEqual([1, 1]);
      const garments = await prisma.garment.findMany({ where: { id: { in: garmentIds } } });
      expect(garments.every((g) => g.lastWornAt !== null)).toBe(true);
      expect(await prisma.outfitHistory.count({ where: { userId: me.id } })).toBe(1);
    });

    it('answers a repeat the same day with the existing entry and counts nothing twice', async () => {
      const me = await newUser();
      const { outfitId, garmentIds } = await seedOutfit(me);
      const first = await wear(me, outfitId, { rating: 5 }).expect(201);

      const again = await wear(me, outfitId, { rating: 1 }).expect(200);

      expect(again.body.data.id).toBe(first.body.data.id);
      expect(again.body.data.rating).toBe(5); // the first entry stands
      expect(await counters(garmentIds)).toEqual([1, 1]);
      expect(await prisma.outfitHistory.count({ where: { userId: me.id } })).toBe(1);
    });

    it('records exactly one wear when two requests arrive at the same moment', async () => {
      const me = await newUser();
      const { outfitId, garmentIds } = await seedOutfit(me);

      const [a, b] = await Promise.all([wear(me, outfitId), wear(me, outfitId)]);

      expect([a.status, b.status].sort()).toEqual([200, 201]);
      expect(a.body.data.id).toBe(b.body.data.id);
      expect(await counters(garmentIds)).toEqual([1, 1]);
      expect(await prisma.outfitHistory.count({ where: { userId: me.id } })).toBe(1);
    });

    it('counts a different outfit sharing a garment, and a new day, as separate wears', async () => {
      const me = await newUser();
      const first = await seedOutfit(me);
      const second = await seedOutfit(me, [first.garmentIds[0] as string]);

      await wear(me, first.outfitId).expect(201);
      await wear(me, second.outfitId).expect(201); // same day, different outfit
      const shared = await prisma.garment.findUniqueOrThrow({
        where: { id: first.garmentIds[0] as string },
      });
      expect(shared.wearCount).toBe(2);

      // Yesterday's wear (always a previous UTC day) does not block today's.
      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);
      const third = await seedOutfit(me);
      await prisma.outfitHistory.create({
        data: {
          userId: me.id,
          outfitId: third.outfitId,
          wornAt: new Date(startOfToday.getTime() - 60_000),
        },
      });
      await wear(me, third.outfitId).expect(201);
      expect(await prisma.outfitHistory.count({ where: { outfitId: third.outfitId } })).toBe(2);
    });

    it("404s, and counts nothing, for another user's outfit", async () => {
      const [me, other] = [await newUser(), await newUser()];
      const { outfitId, garmentIds } = await seedOutfit(me);

      await wear(other, outfitId).expect(404);

      expect(await counters(garmentIds)).toEqual([0, 0]);
      expect(await prisma.outfitHistory.count({ where: { outfitId } })).toBe(0);
    });

    it('rejects a rating outside 1-5 and records nothing', async () => {
      const me = await newUser();
      const { outfitId } = await seedOutfit(me);
      await wear(me, outfitId, { rating: 9 }).expect(400);
      expect(await prisma.outfitHistory.count({ where: { userId: me.id } })).toBe(0);
    });
  });
});
