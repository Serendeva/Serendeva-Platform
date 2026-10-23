import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { S3Client } from '@aws-sdk/client-s3';
import { outfitRecommendDataSchema, type PreferencesResponse } from '@serendeva/types';
import { Queue } from 'bullmq';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-preferences.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';
const URL_PREFS = '/api/v1/users/me/preferences';
const DAILY = '/api/v1/outfits/suggestions/daily';

interface User {
  id: string;
  token: string;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Style preferences (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (u: User): { Authorization: string } => ({ Authorization: `Bearer ${u.token}` });
  const getPrefs = (u: User): request.Test => http().get(URL_PREFS).set(bearer(u));
  const putPrefs = (u: User, body: unknown): request.Test =>
    http()
      .put(URL_PREFS)
      .set(bearer(u))
      .send(body as object);
  const storedRows = async (u: User): Promise<Array<{ key: string; value: unknown }>> =>
    prisma.userPreference.findMany({
      where: { userId: u.id },
      select: { key: true, value: true },
      orderBy: { key: 'asc' },
    });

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
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      const jobs = await prisma.processingJob.findMany({
        where: { userId: { in: ids } },
        select: { id: true },
      });
      if (jobs.length > 0) {
        const url = new URL(redisUrl);
        const queue = new Queue('outfit', {
          prefix: process.env.QUEUE_PREFIX,
          connection: { host: url.hostname, port: Number(url.port) || 6379 },
        });
        await Promise.all(
          jobs.map(async (j) => (await queue.getJob(j.id))?.remove().catch(() => undefined)),
        );
        await queue.close();
        await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
      }
    }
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

  describe('the routes', () => {
    it('rejects unauthenticated calls', async () => {
      await http().get(URL_PREFS).expect(401);
      await http()
        .put(URL_PREFS)
        .send({ preferredStyles: ['CASUAL'] })
        .expect(401);
    });

    it('answers empty lists and a null updatedAt, never a 404, when nothing is stored', async () => {
      const me = await newUser();
      const res = await getPrefs(me).expect(200);
      expect(res.body).toEqual({
        success: true,
        data: { preferredStyles: [], dislikedColors: [], updatedAt: null },
      });
    });

    it('stores what is put and reads it back, colours upper-cased, under the keys the recommender reads', async () => {
      const me = await newUser();
      const put = await putPrefs(me, {
        preferredStyles: ['SMART_CASUAL', 'SPORTY'],
        dislikedColors: ['#ff0000', '#0a0B0c'],
      }).expect(200);
      expect(put.body.success).toBe(true);
      const expected = {
        preferredStyles: ['SMART_CASUAL', 'SPORTY'],
        dislikedColors: ['#FF0000', '#0A0B0C'],
      };
      expect(put.body.data).toMatchObject(expected);

      const got = (await getPrefs(me).expect(200)).body.data as PreferencesResponse;
      expect(got).toMatchObject(expected);
      expect(new Date(got.updatedAt ?? '').toISOString()).toBe(got.updatedAt);
      expect(got.updatedAt).toBe(put.body.data.updatedAt);

      expect(await storedRows(me)).toEqual([
        { key: 'disliked_colors', value: ['#FF0000', '#0A0B0C'] },
        { key: 'preferred_styles', value: ['SMART_CASUAL', 'SPORTY'] },
      ]);
    });

    it('replaces a list wholesale and leaves the list that was not sent alone', async () => {
      const me = await newUser();
      await putPrefs(me, {
        preferredStyles: ['CASUAL', 'FORMAL'],
        dislikedColors: ['#111111'],
      }).expect(200);

      const res = await putPrefs(me, { preferredStyles: ['VINTAGE'] }).expect(200);

      expect(res.body.data).toMatchObject({
        preferredStyles: ['VINTAGE'],
        dislikedColors: ['#111111'],
      });
      expect((await getPrefs(me)).body.data).toMatchObject({
        preferredStyles: ['VINTAGE'],
        dislikedColors: ['#111111'],
      });
    });

    it('removes the row when an empty list is sent, and only that row', async () => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: ['CASUAL'], dislikedColors: ['#111111'] }).expect(200);

      const res = await putPrefs(me, { dislikedColors: [] }).expect(200);

      expect(res.body.data).toMatchObject({ preferredStyles: ['CASUAL'], dislikedColors: [] });
      expect(await storedRows(me)).toEqual([{ key: 'preferred_styles', value: ['CASUAL'] }]);

      const cleared = await putPrefs(me, { preferredStyles: [] }).expect(200);
      expect(cleared.body.data).toEqual({
        preferredStyles: [],
        dislikedColors: [],
        updatedAt: null,
      });
      expect(await storedRows(me)).toEqual([]);
    });

    it('clearing a list that was never set is fine', async () => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: [] }).expect(200);
      expect(await storedRows(me)).toEqual([]);
    });

    it.each([
      ['an empty body', {}],
      ['an unknown key', { preferredStyles: ['CASUAL'], favoriteBrands: ['x'] }],
      ['only an unknown key', { favoriteBrands: ['x'] }],
      ['a style that does not exist', { preferredStyles: ['GOTH'] }],
      ['a lower-case style', { preferredStyles: ['casual'] }],
      ['duplicate styles', { preferredStyles: ['CASUAL', 'CASUAL'] }],
      ['nine styles', { preferredStyles: Array(9).fill('CASUAL') }],
      ['a colour name', { dislikedColors: ['red'] }],
      ['a short hex', { dislikedColors: ['#f00'] }],
      ['the same colour in two cases', { dislikedColors: ['#ff0000', '#FF0000'] }],
      [
        'thirteen colours',
        {
          dislikedColors: Array.from(
            { length: 13 },
            (_, i) => `#0000${i.toString(16).padStart(2, '0')}`,
          ),
        },
      ],
      ['a list that is a string', { preferredStyles: 'CASUAL' }],
      ['null', { preferredStyles: null }],
    ])('answers 400 VALIDATION_ERROR on %s and changes nothing', async (_what, body) => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: ['FORMAL'], dislikedColors: ['#222222'] }).expect(200);

      const res = await putPrefs(me, body).expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await storedRows(me)).toEqual([
        { key: 'disliked_colors', value: ['#222222'] },
        { key: 'preferred_styles', value: ['FORMAL'] },
      ]);
    });

    it('writes both lists or neither: an invalid list sent beside a valid one stores nothing', async () => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: ['CASUAL'], dislikedColors: ['nope'] }).expect(400);
      expect(await storedRows(me)).toEqual([]);
    });

    it("keeps each user's preferences to themselves", async () => {
      const [a, b] = [await newUser(), await newUser()];
      await putPrefs(a, { preferredStyles: ['STREETWEAR'], dislikedColors: ['#ABCDEF'] }).expect(
        200,
      );

      expect((await getPrefs(b).expect(200)).body.data).toEqual({
        preferredStyles: [],
        dislikedColors: [],
        updatedAt: null,
      });
      await putPrefs(b, { preferredStyles: ['BOHEMIAN'] }).expect(200);

      expect((await getPrefs(a)).body.data).toMatchObject({
        preferredStyles: ['STREETWEAR'],
        dislikedColors: ['#ABCDEF'],
      });
      expect((await getPrefs(b)).body.data).toMatchObject({
        preferredStyles: ['BOHEMIAN'],
        dislikedColors: [],
      });
    });

    it('is not part of the profile response', async () => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: ['CASUAL'] }).expect(200);
      const profile = await http().get('/api/v1/users/me').set(bearer(me)).expect(200);
      expect(JSON.stringify(profile.body)).not.toMatch(/preferredStyles|dislikedColors/);
    });

    it('goes with the account (rows cascade)', async () => {
      const me = await newUser();
      await putPrefs(me, { preferredStyles: ['CASUAL'], dislikedColors: ['#111111'] }).expect(200);
      await prisma.user.delete({ where: { id: me.id } });
      expect(await prisma.userPreference.count({ where: { userId: me.id } })).toBe(0);
    });
  });

  describe('the daily suggestions', () => {
    async function seedGarments(u: User, count: number): Promise<void> {
      for (let i = 0; i < count; i++) {
        await prisma.garment.create({
          data: {
            userId: u.id,
            status: 'READY',
            category: i % 2 === 0 ? 'TOP' : 'BOTTOM',
            originalImageKey: `users/${u.id}/garments/o${i}/original.jpg`,
            processedImageKey: `users/${u.id}/garments/p${i}/processed.webp`,
            thumbnailKey: `users/${u.id}/garments/p${i}/thumb.webp`,
            primaryColor: '#112233',
          },
        });
      }
    }

    /** Delivers an empty `outfit:recommend` result through the real signed worker callback. */
    async function finish(jobId: string): Promise<void> {
      const rawBody = JSON.stringify({
        contractVersion: '1.1.0',
        jobId,
        type: 'outfit:recommend',
        status: 'COMPLETED',
        entityId: 'DAILY',
        result: { modelVersion: 'e2e-fim', outfits: [] },
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e@1.0.0',
      });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = crypto
        .createHmac('sha256', INTERNAL_SECRET)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      await http()
        .post(`/internal/jobs/${jobId}/callback`)
        .set('Content-Type', 'application/json')
        .set('X-Serendeva-Timestamp', timestamp)
        .set('X-Serendeva-Signature', signature)
        .send(rawBody)
        .expect(200);
    }

    const snapshotOf = async (
      jobId: string,
    ): Promise<ReturnType<typeof outfitRecommendDataSchema.parse>> =>
      outfitRecommendDataSchema.parse(
        (await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } })).payload,
      );

    it('hands the worker exactly what was saved, in the shape the contract expects', async () => {
      const me = await newUser();
      await seedGarments(me, 2);
      await putPrefs(me, {
        preferredStyles: ['SMART_CASUAL', 'SPORTY'],
        dislikedColors: ['#ff0000'],
      }).expect(200);

      const queued = await http().get(DAILY).set(bearer(me)).expect(202);

      const snapshot = await snapshotOf(queued.body.data.jobId as string);
      expect(snapshot.user.preferences).toEqual({
        preferredStyles: ['SMART_CASUAL', 'SPORTY'],
        dislikedColors: ['#FF0000'],
      });
    });

    it('leaves a list out of the snapshot once it is cleared', async () => {
      const me = await newUser();
      await seedGarments(me, 2);
      await putPrefs(me, { preferredStyles: ['SPORTY'], dislikedColors: ['#ff0000'] }).expect(200);
      await putPrefs(me, { dislikedColors: [] }).expect(200);

      const queued = await http().get(DAILY).set(bearer(me)).expect(202);

      expect((await snapshotOf(queued.body.data.jobId as string)).user.preferences).toEqual({
        preferredStyles: ['SPORTY'],
      });
    });

    it("starts a new run when preferences change after today's run finished, and serves the cache otherwise", async () => {
      const me = await newUser();
      await seedGarments(me, 2);
      await putPrefs(me, { preferredStyles: ['CASUAL'] }).expect(200);
      const first = (await http().get(DAILY).set(bearer(me)).expect(202)).body.data.jobId as string;
      await finish(first);

      // Nothing changed: today's finished run is served.
      expect((await http().get(DAILY).set(bearer(me)).expect(200)).body.data).toEqual([]);
      // Saving the same lists again (even recased) is not a change.
      await putPrefs(me, { preferredStyles: ['CASUAL'] }).expect(200);
      await http().get(DAILY).set(bearer(me)).expect(200);

      // A change: the stale set is not served, a new run starts with the new preferences.
      await putPrefs(me, { preferredStyles: ['FORMAL'], dislikedColors: ['#00ff00'] }).expect(200);
      const second = (await http().get(DAILY).set(bearer(me)).expect(202)).body.data
        .jobId as string;
      expect(second).not.toBe(first);
      expect((await snapshotOf(second)).user.preferences).toEqual({
        preferredStyles: ['FORMAL'],
        dislikedColors: ['#00FF00'],
      });
      // While that run is in flight it is the one reported.
      expect((await http().get(DAILY).set(bearer(me)).expect(202)).body.data.jobId).toBe(second);

      // Once it finishes the new set is cached for the new preferences.
      await finish(second);
      await http().get(DAILY).set(bearer(me)).expect(200);

      // Clearing everything is a change as well.
      await putPrefs(me, { preferredStyles: [], dislikedColors: [] }).expect(200);
      const third = (await http().get(DAILY).set(bearer(me)).expect(202)).body.data.jobId as string;
      expect(third).not.toBe(second);
      expect((await snapshotOf(third)).user.preferences).toEqual({});
    });
  });
});
