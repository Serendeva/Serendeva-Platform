import * as crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import { outfitRecommendDataSchema, WS_EVENTS } from '@serendeva/types';
import { Queue, Worker } from 'bullmq';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';
import {
  DAILY_RUN_QUOTA,
  STALE_RUN_MS,
} from '../src/modules/outfit/recommendation/recommendation.constants';
import { SocketIoAdapter } from '../src/modules/notification/realtime/socket-io.adapter';

const DOMAIN = '@e2e-recommend.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';
const DAILY = '/api/v1/outfits/suggestions/daily';
const WAIT_MS = 3000;

interface User {
  id: string;
  token: string;
}

interface Client {
  readonly socket: Socket;
  readonly inbox: Array<{ event: string; payload: unknown }>;
}

interface SuggestedOutfit {
  items: string[];
  matchScore?: number;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Daily outfit suggestions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let seq = 0;
  const sockets: Socket[] = [];
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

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
    app.useWebSocketAdapter(new SocketIoAdapter(app));
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    prisma = moduleRef.get(PrismaService);
  });

  afterEach(async () => {
    sockets.splice(0).forEach((s) => s.disconnect());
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
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = (): ReturnType<typeof request> => request(baseUrl);
  const auth = (u: User): { Authorization: string } => ({ Authorization: `Bearer ${u.token}` });
  const getDaily = (u: User, query = ''): request.Test =>
    http().get(`${DAILY}${query}`).set(auth(u));

  async function newUser(): Promise<User> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id, token: res.body.data.accessToken as string };
  }

  async function seedGarments(u: User, count: number): Promise<string[]> {
    const categories = ['TOP', 'BOTTOM', 'FOOTWEAR', 'OUTERWEAR'] as const;
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const garment = await prisma.garment.create({
        data: {
          userId: u.id,
          status: 'READY',
          category: categories[i % categories.length],
          originalImageKey: `users/${u.id}/garments/o${i}/original.jpg`,
          processedImageKey: `users/${u.id}/garments/p${i}/processed.webp`,
          thumbnailKey: `users/${u.id}/garments/p${i}/thumb.webp`,
          primaryColor: '#112233',
          tags: ['e2e'],
        },
      });
      ids.push(garment.id);
    }
    return ids;
  }

  /** Delivers an `outfit:recommend` result through the real signed worker callback. */
  async function deliver(jobId: string, outfits: SuggestedOutfit[]): Promise<void> {
    const rawBody = JSON.stringify({
      contractVersion: '1.1.0',
      jobId,
      type: 'outfit:recommend',
      status: 'COMPLETED',
      entityId: 'DAILY',
      result: {
        modelVersion: 'e2e-fim',
        outfits: outfits.map((o) => ({
          matchScore: o.matchScore ?? 80,
          occasion: 'DAILY',
          source: 'WARDROBE',
          reasoning: 'Chosen for a balanced palette',
          items: o.items.map((garmentId) => ({ garmentId, catalogItemId: null, category: 'TOP' })),
        })),
      },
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

  function connect(u: User): Promise<Client> {
    const socket = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: u.token },
      reconnection: false,
    });
    sockets.push(socket);
    const inbox: Client['inbox'] = [];
    socket.onAny((event: string, payload: unknown) => inbox.push({ event, payload }));
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve({ socket, inbox }));
      socket.once('connect_error', reject);
    });
  }

  async function until(what: string, condition: () => boolean | Promise<boolean>): Promise<void> {
    const deadline = Date.now() + WAIT_MS;
    while (!(await condition())) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  const eventsOf = (c: Client, event: string): unknown[] =>
    c.inbox.filter((m) => m.event === event).map((m) => m.payload);

  /** Starts a run and returns its job id (user must own READY garments). */
  async function startRun(u: User): Promise<string> {
    const res = await getDaily(u).expect(202);
    return res.body.data.jobId as string;
  }

  it('queues a run whose snapshot holds closet attributes and no storage keys', async () => {
    const me = await newUser();
    await seedGarments(me, 3);

    const jobId = await startRun(me);

    const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job).toMatchObject({
      type: 'outfit:recommend',
      status: 'QUEUED',
      userId: me.id,
      entityType: 'suggestions',
      entityId: 'DAILY',
    });
    const payload = outfitRecommendDataSchema.parse(job.payload);
    expect(payload.garments).toHaveLength(3);
    expect(payload.user).toMatchObject({ id: me.id });
    expect(JSON.stringify(job.payload)).not.toMatch(/ImageKey|thumbnailKey|users\//);
  });

  it("stores the worker's outfits (own garments only), exposes only their ids on the job, and serves them", async () => {
    const [me, other] = [await newUser(), await newUser()];
    const [g1, g2, g3] = await seedGarments(me, 3);
    const [foreign] = await seedGarments(other, 1);
    if (!g1 || !g2 || !g3 || !foreign) throw new Error('test setup failed');
    const jobId = await startRun(me);

    await deliver(jobId, [
      { items: [g1, g2], matchScore: 90 },
      { items: [g3, foreign] }, // one foreign garment leaves only one valid item: dropped
    ]);

    const jobView = await http().get(`/api/v1/jobs/${jobId}`).set(auth(me)).expect(200);
    expect(jobView.body.data.status).toBe('COMPLETED');
    expect(Object.keys(jobView.body.data.result)).toEqual(['outfitIds']);
    expect(jobView.body.data.result.outfitIds).toHaveLength(1);

    const res = await getDaily(me).expect(200);
    expect(res.body.data).toHaveLength(1);
    const outfit = res.body.data[0];
    expect(outfit).toMatchObject({
      id: jobView.body.data.result.outfitIds[0],
      isGenerated: true,
      isSaved: false,
      source: 'WARDROBE',
      reasoning: 'Chosen for a balanced palette',
      modelVersion: 'e2e-fim',
    });
    expect(outfit.items.map((i: { garment: { id: string } }) => i.garment.id)).toEqual([g1, g2]);
    // deliver() claims every item is a TOP; the stored categories are the garments' own (TOP, BOTTOM).
    expect(outfit.items.map((i: { category: string }) => i.category)).toEqual(['TOP', 'BOTTOM']);
    expect(JSON.stringify(res.body)).not.toMatch(/"(original|processed)ImageKey"|"thumbnailKey"/);
    const stored = await prisma.outfit.findUniqueOrThrow({ where: { id: outfit.id } });
    expect(stored).toMatchObject({ userId: me.id, requestType: 'DAILY' });
  });

  it('applies a result returned by a real BullMQ worker, the primary result channel', async () => {
    const me = await newUser();
    const [g1, g2] = await seedGarments(me, 2);
    if (!g1 || !g2) throw new Error('test setup failed');
    const url = new URL(redisUrl);
    const worker = new Worker(
      'outfit',
      async (bullJob) => ({
        contractVersion: '1.1.0',
        jobId: bullJob.id,
        type: 'outfit:recommend',
        status: 'COMPLETED',
        entityId: 'DAILY',
        result: {
          modelVersion: 'e2e-worker',
          outfits: [
            {
              matchScore: 77,
              occasion: 'DAILY',
              source: 'WARDROBE',
              reasoning: 'From a real worker',
              items: [g1, g2].map((garmentId) => ({
                garmentId,
                catalogItemId: null,
                category: 'TOP',
              })),
            },
          ],
        },
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        workerVersion: 'e2e-worker@1.0.0',
      }),
      {
        connection: { host: url.hostname, port: Number(url.port) || 6379 },
        prefix: process.env.QUEUE_PREFIX,
      },
    );
    try {
      const jobId = await startRun(me);

      await until('the job to complete', async () => {
        const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
        return job.status === 'COMPLETED';
      });

      const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job.startedAt).not.toBeNull(); // the `active` event was heard too
      const res = await getDaily(me).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        reasoning: 'From a real worker',
        modelVersion: 'e2e-worker',
      });
    } finally {
      await worker.close();
    }
  });

  it('pushes job:completed and outfit:suggested to the owner only', async () => {
    const [me, other] = [await newUser(), await newUser()];
    const [g1, g2] = await seedGarments(me, 2);
    if (!g1 || !g2) throw new Error('test setup failed');
    const [mine, theirs] = [await connect(me), await connect(other)];
    const jobId = await startRun(me);

    await deliver(jobId, [{ items: [g1, g2] }]);

    await until(
      "the owner's pushes",
      () => eventsOf(mine, WS_EVENTS.OUTFIT_SUGGESTED).length === 1,
    );
    expect(eventsOf(mine, WS_EVENTS.JOB_COMPLETED)).toHaveLength(1);
    const suggested = eventsOf(mine, WS_EVENTS.OUTFIT_SUGGESTED)[0] as {
      outfitIds: string[];
      requestType: string;
    };
    expect(suggested.requestType).toBe('DAILY');
    expect(suggested.outfitIds).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 150));
    expect(theirs.inbox).toEqual([]); // positive control above: the owner did receive them
  });

  it('creates no extra outfit and sends one push when the same result is delivered twice', async () => {
    const me = await newUser();
    const [g1, g2] = await seedGarments(me, 2);
    if (!g1 || !g2) throw new Error('test setup failed');
    const client = await connect(me);
    const jobId = await startRun(me);

    await deliver(jobId, [{ items: [g1, g2] }]);
    await deliver(jobId, [{ items: [g1, g2] }]); // replay

    await until('the push', () => eventsOf(client, WS_EVENTS.OUTFIT_SUGGESTED).length >= 1);
    await new Promise((r) => setTimeout(r, 200));
    expect(eventsOf(client, WS_EVENTS.OUTFIT_SUGGESTED)).toHaveLength(1);
    expect(await prisma.outfit.count({ where: { userId: me.id } })).toBe(1);
  });

  it('starts exactly one run when two requests arrive at the same time', async () => {
    const me = await newUser();
    await seedGarments(me, 2);

    const [a, b] = await Promise.all([getDaily(me), getDaily(me)]);

    expect([a.status, b.status]).toEqual([202, 202]);
    expect(a.body.data.jobId).toBe(b.body.data.jobId);
    expect(
      await prisma.processingJob.count({ where: { userId: me.id, type: 'outfit:recommend' } }),
    ).toBe(1);
  });

  it('answers an empty list without starting anything when the closet has no processed garment', async () => {
    const me = await newUser();
    await prisma.garment.create({
      data: { userId: me.id, status: 'PROCESSING', originalImageKey: 'o.jpg' },
    });

    const res = await getDaily(me).expect(200);

    expect(res.body.data).toEqual([]);
    expect(await prisma.processingJob.count({ where: { userId: me.id } })).toBe(0);
  });

  it('serves an empty result from cache, and ?refresh=true starts a new run', async () => {
    const me = await newUser();
    await seedGarments(me, 2);
    const jobId = await startRun(me);
    await deliver(jobId, []); // the worker found nothing suitable

    const cached = await getDaily(me).expect(200);
    expect(cached.body.data).toEqual([]);
    expect(await prisma.processingJob.count({ where: { userId: me.id } })).toBe(1);

    const refreshed = await getDaily(me, '?refresh=true').expect(202);
    expect(refreshed.body.data.jobId).not.toBe(jobId);
  });

  it('fails a run lost for over ten minutes, tells its owner, and starts a fresh one', async () => {
    const me = await newUser();
    await seedGarments(me, 2);
    const client = await connect(me);
    const lost = await prisma.processingJob.create({
      data: {
        type: 'outfit:recommend',
        status: 'QUEUED',
        contractVersion: '1.1.0',
        payload: {},
        inputHash: 'h',
        traceId: 't',
        userId: me.id,
        entityType: 'suggestions',
        entityId: 'DAILY',
        queuedAt: new Date(Date.now() - STALE_RUN_MS - 60_000),
      },
    });

    const res = await getDaily(me).expect(202);

    expect(res.body.data.jobId).not.toBe(lost.id);
    const reaped = await prisma.processingJob.findUniqueOrThrow({ where: { id: lost.id } });
    expect(reaped).toMatchObject({ status: 'FAILED', errorCode: 'TIMED_OUT' });
    await until(
      "the owner's job:failed",
      () => eventsOf(client, WS_EVENTS.JOB_FAILED).length === 1,
    );
    expect(eventsOf(client, WS_EVENTS.JOB_FAILED)[0]).toMatchObject({ jobId: lost.id });
  });

  describe('daily limit', () => {
    const seedFinishedRuns = async (u: User, count: number, errorCode: string): Promise<void> => {
      await prisma.processingJob.createMany({
        data: Array.from({ length: count }, () => ({
          type: 'outfit:recommend',
          status: 'FAILED' as const,
          contractVersion: '1.1.0',
          payload: {},
          inputHash: 'h',
          traceId: 't',
          userId: u.id,
          entityType: 'suggestions',
          entityId: 'DAILY',
          errorCode,
          completedAt: new Date(),
        })),
      });
    };

    it('refuses the 21st run of the day with RATE_LIMIT_EXCEEDED', async () => {
      const me = await newUser();
      await seedGarments(me, 2);
      await seedFinishedRuns(me, DAILY_RUN_QUOTA, 'WORKER_FAILED');

      const res = await getDaily(me).expect(429);

      expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('does not count runs that never reached the worker', async () => {
      const me = await newUser();
      await seedGarments(me, 2);
      await seedFinishedRuns(me, DAILY_RUN_QUOTA, 'ENQUEUE_FAILED');

      await getDaily(me).expect(202);
    });
  });

  it("never shows one user's suggestions to another", async () => {
    const [me, other] = [await newUser(), await newUser()];
    const [g1, g2] = await seedGarments(me, 2);
    await seedGarments(other, 2);
    if (!g1 || !g2) throw new Error('test setup failed');
    await deliver(await startRun(me), [{ items: [g1, g2] }]);

    const theirs = await getDaily(other).expect(202); // their own run, not mine
    expect(theirs.body.data).not.toHaveProperty('length');
    const list = await http().get('/api/v1/outfits').set(auth(other)).expect(200);
    expect(list.body.data).toEqual([]);
  });
});
