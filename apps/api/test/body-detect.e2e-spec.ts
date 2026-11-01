import * as crypto from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import { Worker } from 'bullmq';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { QueueService } from '../src/infrastructure/queue/queue.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-body-detect.test';
const API = '/api/v1';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';
const MEASUREMENTS = {
  heightCm: 175.5,
  chestCm: 96.2,
  waistCm: 82.1,
  hipsCm: 98,
  shoulderWidthCm: 45.3,
  armLengthCm: 62,
  inseamCm: 79.5,
  neckCircCm: 38,
};

const signCallback = (timestamp: string, rawBody: string): string =>
  crypto.createHmac('sha256', INTERNAL_SECRET).update(`${timestamp}.${rawBody}`).digest('hex');

const jpeg = (): Promise<Buffer> =>
  sharp({ create: { width: 400, height: 400, channels: 3, background: { r: 90, g: 60, b: 200 } } })
    .jpeg()
    .toBuffer();

/** A worker result envelope for `job` (what the signed callback and a BullMQ return value both carry). */
function envelope(
  job: { id: string; entityId: string | null },
  result: unknown,
): Record<string, unknown> {
  return {
    contractVersion: '1.2.0',
    jobId: job.id,
    type: 'body:measure',
    status: 'COMPLETED',
    entityId: job.entityId,
    result,
    error: null,
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    workerVersion: 'e2e-stub@1.0.0',
  };
}

const workerResult = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  measurements: MEASUREMENTS,
  confidence: 0.83,
  bodyType: 'MESOMORPH',
  photosDeleted: true,
  ...overrides,
});

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('POST /users/me/body-metrics/detect (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  // Every call the storage layer makes to R2 (the client is stubbed; nothing leaves the process).
  let s3SendMock: ReturnType<typeof vi.fn>;
  let image: Buffer;

  beforeAll(async () => {
    image = await jpeg();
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
          s3SendMock = vi.fn(async () => ({ Contents: [], IsTruncated: false }));
          client.send = s3SendMock as unknown as typeof client.send;
          return client;
        },
      })
      // The route is @Throttle'd at 5/60s and this file makes far more calls from one loopback client.
      // No test asserts on 429; only the backing store is swapped, the guard still runs.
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

  afterAll(async () => {
    await app?.close();
  });

  afterEach(async () => {
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
      await prisma.bodyMetrics.deleteMany({ where: { userId: { in: ids } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
    }
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  interface Account {
    readonly token: string;
    readonly id: string;
  }

  /** Registered user; consent and a verified email are on unless the test turns them off. */
  async function account(
    name: string,
    { consent = true, verified = true }: { consent?: boolean; verified?: boolean } = {},
  ): Promise<Account> {
    const email = `${name}${DOMAIN}`;
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/register`)
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const token = res.body.data.accessToken as string;
    if (consent) {
      await request(app.getHttpServer())
        .put(`${API}/users/me/consents/body-data`)
        .set('Authorization', `Bearer ${token}`)
        .send({ granted: true })
        .expect(200);
    }
    const user = await prisma.user.update({
      where: { email },
      data: { isVerified: verified },
      select: { id: true },
    });
    return { token, id: user.id };
  }

  /** `front` / `side`: omitted = a valid photo, `null` = leave the file out, a Buffer = send exactly that. */
  function detect(
    who: Account,
    {
      fields = { referenceObject: 'A4_PAPER' },
      front,
      side,
      key = null,
    }: {
      fields?: Record<string, string>;
      front?: Buffer | null;
      side?: Buffer | null;
      key?: string | null;
    } = {},
  ): request.Test {
    let req = request(app.getHttpServer())
      .post(`${API}/users/me/body-metrics/detect`)
      .set('Authorization', `Bearer ${who.token}`);
    if (key !== null) req = req.set('Idempotency-Key', key);
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    const frontBuf = front === undefined ? image : front;
    const sideBuf = side === undefined ? image : side;
    if (frontBuf) req = req.attach('frontPhoto', frontBuf, 'front.jpg');
    if (sideBuf) req = req.attach('sidePhoto', sideBuf, 'side.jpg');
    return req;
  }

  const jobsOf = (who: Account) =>
    prisma.processingJob.findMany({
      where: { userId: who.id, type: 'body:measure' },
      orderBy: { queuedAt: 'asc' },
    });

  /** Keys written / prefixes deleted since the mock was last cleared. */
  const written = (): string[] =>
    s3SendMock.mock.calls
      .map(([command]) => command as { constructor: { name: string }; input: { Key?: string } })
      .filter((command) => command.constructor.name === 'PutObjectCommand')
      .map((command) => command.input.Key ?? '');
  const listedPrefixes = (): string[] =>
    s3SendMock.mock.calls
      .map(([command]) => command as { constructor: { name: string }; input: { Prefix?: string } })
      .filter((command) => command.constructor.name === 'ListObjectsV2Command')
      .map((command) => command.input.Prefix ?? '');

  async function callback(job: { id: string }, body: Record<string, unknown>): Promise<void> {
    const rawBody = JSON.stringify(body);
    const timestamp = String(Math.floor(Date.now() / 1000));
    await request(app.getHttpServer())
      .post(`/internal/jobs/${job.id}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signCallback(timestamp, rawBody))
      .send(rawBody)
      .expect(200);
  }

  /** Starts a stand-in for the `serendeva-ai` worker that answers every body job with `result`, until `jobId` ends. */
  async function withStubWorker(result: Record<string, unknown>, jobId: string): Promise<void> {
    const url = new URL(redisUrl);
    const worker = new Worker(
      'body',
      async (bullJob) => envelope({ id: String(bullJob.id), entityId: null }, result),
      {
        prefix: process.env.QUEUE_PREFIX,
        connection: {
          host: url.hostname,
          port: Number(url.port) || 6379,
          username: url.username || undefined,
          password: url.password || undefined,
          maxRetriesPerRequest: null,
        },
      },
    );
    try {
      await vi.waitFor(
        async () => {
          const row = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
          expect(['COMPLETED', 'FAILED']).toContain(row.status);
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await worker.close();
    }
  }

  describe('who may start a scan', () => {
    it('403 CONSENT_REQUIRED without body-data consent: nothing stored, uploaded or queued', async () => {
      const who = await account('no-consent', { consent: false });
      s3SendMock.mockClear();
      const res = await detect(who).expect(403);
      expect(res.body.error.code).toBe('CONSENT_REQUIRED');
      expect(await jobsOf(who)).toHaveLength(0);
      expect(s3SendMock).not.toHaveBeenCalled();
    });

    it('403 EMAIL_NOT_VERIFIED for an unverified email: nothing stored, uploaded or queued', async () => {
      const who = await account('unverified', { verified: false });
      s3SendMock.mockClear();
      const res = await detect(who).expect(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(await jobsOf(who)).toHaveLength(0);
      expect(s3SendMock).not.toHaveBeenCalled();
    });

    it('checks consent before it looks at the upload (a junk file is a 403, not a 400)', async () => {
      const who = await account('no-consent-junk', { consent: false });
      await detect(who, { front: Buffer.from('not an image') }).expect(403);
    });

    it('401 without a token', async () => {
      await request(app.getHttpServer()).post(`${API}/users/me/body-metrics/detect`).expect(401);
    });
  });

  describe('bad requests start nothing and leave the user free to try again', () => {
    it.each([
      ['no side photo', { side: null }],
      ['no front photo', { front: null }],
      ['no reference object', { fields: {} }],
      ['an unknown reference object', { fields: { referenceObject: 'COIN' } }],
      ['NONE as the reference object', { fields: { referenceObject: 'NONE' } }],
    ])('400 on %s, with no job and no photo stored', async (_label, options) => {
      const who = await account(`bad-${Math.random().toString(36).slice(2, 8)}`);
      s3SendMock.mockClear();
      await detect(who, options).expect(400);
      expect(await jobsOf(who)).toHaveLength(0);
      expect(written()).toEqual([]);
    });

    it('a file that is not an image: 400, the job is closed, the photos are deleted and a retry is accepted', async () => {
      const who = await account('junk-file');
      s3SendMock.mockClear();
      const bad = await detect(who, { side: Buffer.from('definitely not an image') }).expect(400);
      expect(bad.body.error.code).toBe('FILE_INVALID_TYPE');

      const [failed] = await jobsOf(who);
      expect(failed).toMatchObject({ status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' });
      // the front photo had already been stored; its folder is wiped right away, not at the sweep
      expect(listedPrefixes()).toContain(`tmp/body-photos/${who.id}/${failed?.id}/`);

      await detect(who).expect(202);
    });
  });

  describe('a started scan', () => {
    it('202: a queued job whose photos sit only under the transient folder and whose payload points at them', async () => {
      const who = await account('happy');
      await prisma.bodyMetrics.create({ data: { userId: who.id, height: 172, source: 'manual' } });
      s3SendMock.mockClear();

      const res = await detect(who, { fields: { referenceObject: 'CREDIT_CARD' } }).expect(202);
      expect(res.body.data).toEqual({
        jobId: expect.any(String),
        status: 'QUEUED',
        estimatedSeconds: 20,
      });

      const [job] = await jobsOf(who);
      expect(job).toMatchObject({
        id: res.body.data.jobId,
        status: 'QUEUED',
        entityType: 'user',
        entityId: who.id,
      });
      const folder = `tmp/body-photos/${who.id}/${job?.id}/`;
      expect(written().sort()).toHaveLength(2);
      for (const key of written()) expect(key.startsWith(folder)).toBe(true);
      expect(job?.payload).toEqual({
        frontPhotoKey: expect.stringMatching(new RegExp(`^${folder}front`)),
        sidePhotoKey: expect.stringMatching(new RegExp(`^${folder}side`)),
        referenceObject: 'CREDIT_CARD',
        declaredHeightCm: 172,
      });
    });

    it('a double tap: exactly one scan starts, the other is 409 JOB_ALREADY_ACTIVE and uploads nothing', async () => {
      const who = await account('double-tap');
      s3SendMock.mockClear();
      const [a, b] = await Promise.all([detect(who), detect(who)]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([202, 409]);
      const loser = a.status === 409 ? a : b;
      expect(loser.body.error.code).toBe('JOB_ALREADY_ACTIVE');

      expect(await jobsOf(who)).toHaveLength(1);
      expect(written()).toHaveLength(2); // one scan's front + side, not two scans'
    });

    it('a second scan while one runs is 409; once the first ended a new one is accepted', async () => {
      const who = await account('sequential');
      await detect(who).expect(202);
      const res = await detect(who).expect(409);
      expect(res.body.error.code).toBe('JOB_ALREADY_ACTIVE');

      await prisma.processingJob.updateMany({
        where: { userId: who.id },
        data: { status: 'FAILED', completedAt: new Date() },
      });
      await detect(who).expect(202);
    });

    it('a retry with the same Idempotency-Key replays the first answer and starts no second scan', async () => {
      const who = await account('idempotent');
      const key = crypto.randomUUID();
      const first = await detect(who, { key }).expect(202);
      const retry = await detect(who, { key }).expect(202);
      expect(retry.body.data.jobId).toBe(first.body.data.jobId);
      expect(await jobsOf(who)).toHaveLength(1);
    });

    it("a user's scan never blocks another user's", async () => {
      const one = await account('user-one');
      const two = await account('user-two');
      await detect(one).expect(202);
      await detect(two).expect(202);
    });
  });

  describe('a lost scan', () => {
    it('is failed TIMED_OUT, its photos deleted and its slot freed by the next request', async () => {
      const who = await account('lost');
      await detect(who).expect(202);
      const [lost] = await jobsOf(who);
      await prisma.processingJob.update({
        where: { id: lost?.id },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 16 * 60_000) },
      });
      s3SendMock.mockClear();

      const res = await detect(who).expect(202);
      expect(res.body.data.jobId).not.toBe(lost?.id);
      const old = await prisma.processingJob.findUniqueOrThrow({ where: { id: lost?.id } });
      expect(old).toMatchObject({ status: 'FAILED', errorCode: 'TIMED_OUT' });
      await vi.waitFor(() =>
        expect(listedPrefixes()).toContain(`tmp/body-photos/${who.id}/${lost?.id}/`),
      );
    });

    it('is left alone while it is still within its time', async () => {
      const who = await account('slow');
      await detect(who).expect(202);
      const [running] = await jobsOf(who);
      await prisma.processingJob.update({
        where: { id: running?.id },
        data: { status: 'PROCESSING', startedAt: new Date(Date.now() - 60_000) },
      });
      await detect(who).expect(409);
      expect(
        (await prisma.processingJob.findUniqueOrThrow({ where: { id: running?.id } })).status,
      ).toBe('PROCESSING');
    });
  });

  describe('the worker answers', () => {
    it('round trip through BullMQ: the metrics become a photo scan, the job view shows ids only, the photos are deleted', async () => {
      const who = await account('roundtrip');
      await prisma.bodyMetrics.create({
        data: { userId: who.id, height: 170, weight: 68, footLength: 26, source: 'manual' },
      });
      s3SendMock.mockClear();
      const res = await detect(who).expect(202);
      const jobId = res.body.data.jobId as string;

      await withStubWorker(workerResult(), jobId);

      const metrics = await request(app.getHttpServer())
        .get(`${API}/users/me/body-metrics`)
        .set('Authorization', `Bearer ${who.token}`)
        .expect(200);
      expect(metrics.body.data).toMatchObject({
        source: 'photo',
        confidence: 0.83,
        height: 175.5,
        chest: 96.2,
        waist: 82.1,
        hips: 98,
        shoulderWidth: 45.3,
        armLength: 62,
        inseam: 79.5,
        neckCirc: 38,
        // not measured by a photo scan: left exactly as the user had them
        weight: 68,
        footLength: 26,
      });

      const view = await request(app.getHttpServer())
        .get(`${API}/jobs/${jobId}`)
        .set('Authorization', `Bearer ${who.token}`)
        .expect(200);
      expect(view.body.data).toMatchObject({
        status: 'COMPLETED',
        result: { bodyMetricsId: metrics.body.data.id, confidence: 0.83 },
      });
      expect(JSON.stringify(view.body)).not.toMatch(
        /175\.5|96\.2|82\.1|MESOMORPH|tmp\/body-photos/,
      );

      // the raw numbers are not kept on the job row for 30 days
      const stored = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(JSON.stringify(stored.result)).not.toContain('175.5');
      // and the API deletes the folder itself, without relying on the worker's word
      await vi.waitFor(() =>
        expect(listedPrefixes()).toContain(`tmp/body-photos/${who.id}/${jobId}/`),
      );

      // the next scan must not be told the model's own estimate is the user's declared height
      await detect(who).expect(202);
      const [, second] = await jobsOf(who);
      expect(second?.payload).toMatchObject({ declaredHeightCm: null });
    }, 30_000);

    it('applies the signed HTTP callback too, and a duplicate delivery changes nothing', async () => {
      const who = await account('callback');
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });

      await callback(job, envelope(job, workerResult()));
      const first = await prisma.bodyMetrics.findUniqueOrThrow({ where: { userId: who.id } });
      await callback(
        job,
        envelope(job, workerResult({ measurements: { ...MEASUREMENTS, heightCm: 190 } })),
      );

      const again = await prisma.bodyMetrics.findUniqueOrThrow({ where: { userId: who.id } });
      expect(again.height).toBe(175.5);
      expect(again.updatedAt).toEqual(first.updatedAt);
    });

    it.each([
      ['a low-confidence scan', workerResult({ confidence: 0.2 }), 'LOW_CONFIDENCE'],
      [
        'an impossible measurement',
        workerResult({ measurements: { ...MEASUREMENTS, heightCm: 900 } }),
        'INVALID_MEASUREMENTS',
      ],
      ['a result of the wrong shape', { measurements: 'tall' }, 'INVALID_RESULT'],
    ])(
      "%s fails the job with a user-facing code and keeps the user's measurements",
      async (_label, result, code) => {
        const who = await account(`reject-${code.toLowerCase().replace(/_/g, '-')}`);
        await prisma.bodyMetrics.create({
          data: { userId: who.id, height: 170, chest: 90, source: 'manual' },
        });
        const res = await detect(who).expect(202);
        const job = await prisma.processingJob.findUniqueOrThrow({
          where: { id: res.body.data.jobId },
        });

        await callback(job, envelope(job, result));

        const metrics = await prisma.bodyMetrics.findUniqueOrThrow({ where: { userId: who.id } });
        expect(metrics).toMatchObject({ height: 170, chest: 90, source: 'manual' });
        const row = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(row).toMatchObject({ status: 'FAILED', errorCode: code, result: null });

        const view = await request(app.getHttpServer())
          .get(`${API}/jobs/${job.id}`)
          .set('Authorization', `Bearer ${who.token}`)
          .expect(200);
        expect(view.body.data.error.code).toBe(code);
        expect(view.body.data.result).toBeNull();
        // the user can scan again straight away
        await detect(who).expect(202);
      },
    );

    it("a worker failure shows the worker's own user-facing message and stores nothing", async () => {
      const who = await account('worker-fail');
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });

      await callback(job, {
        ...envelope(job, null),
        status: 'FAILED',
        error: {
          code: 'LANDMARKS_NOT_FOUND',
          message: 'We could not see your whole body.',
          retryable: false,
        },
      });

      expect(await prisma.bodyMetrics.count({ where: { userId: who.id } })).toBe(0);
      const view = await request(app.getHttpServer())
        .get(`${API}/jobs/${job.id}`)
        .set('Authorization', `Bearer ${who.token}`)
        .expect(200);
      expect(view.body.data.error).toEqual({
        code: 'LANDMARKS_NOT_FOUND',
        message: 'We could not see your whole body.',
      });
    });
  });

  describe('the user changes their mind while the scan runs', () => {
    it('withdrawing consent cancels the scan and deletes its photos; the late result is ignored', async () => {
      const who = await account('revoke');
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });
      s3SendMock.mockClear();

      await request(app.getHttpServer())
        .put(`${API}/users/me/consents/body-data`)
        .set('Authorization', `Bearer ${who.token}`)
        .send({ granted: false })
        .expect(200);

      expect(await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject(
        {
          status: 'FAILED',
          errorCode: 'ATTEMPT_ABORTED',
        },
      );
      await vi.waitFor(() =>
        expect(listedPrefixes()).toContain(`tmp/body-photos/${who.id}/${job.id}/`),
      );

      await callback(job, envelope(job, workerResult()));
      expect(await prisma.bodyMetrics.count({ where: { userId: who.id } })).toBe(0);
    });

    it('withdrawing consent while the photos are still uploading: 409 SCAN_CANCELLED, nothing is queued, the photos go', async () => {
      const who = await account('revoke-midupload');
      // hold the first photo upload open so the cancel lands inside the request
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let uploading: () => void = () => undefined;
      const firstUpload = new Promise<void>((resolve) => {
        uploading = resolve;
      });
      s3SendMock.mockImplementation(async (command: { constructor: { name: string } }) => {
        if (command.constructor.name === 'PutObjectCommand') {
          uploading();
          await gate;
        }
        return { Contents: [], IsTruncated: false };
      });
      try {
        const pending = detect(who).then((response) => response);
        await firstUpload;
        await request(app.getHttpServer())
          .put(`${API}/users/me/consents/body-data`)
          .set('Authorization', `Bearer ${who.token}`)
          .send({ granted: false })
          .expect(200);
        release();

        const res = await pending;
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SCAN_CANCELLED');
      } finally {
        release();
        s3SendMock.mockImplementation(async () => ({ Contents: [], IsTruncated: false }));
      }

      const [job] = await jobsOf(who);
      expect(job).toMatchObject({ status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' });
      expect(job?.payload).toEqual({}); // the payload was never written to the cancelled job
      expect(await app.get(QueueService).inspectJob('body', job?.id ?? '')).toEqual({
        state: 'missing',
      });
      await vi.waitFor(() =>
        expect(listedPrefixes()).toContain(`tmp/body-photos/${who.id}/${job?.id}/`),
      );
    });

    it('a result that still arrives for an account without consent is refused (CONSENT_REVOKED)', async () => {
      const who = await account('revoked-late');
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });
      // consent removed behind the API's back, so the cancel path never ran
      await prisma.user.update({ where: { id: who.id }, data: { bodyDataConsentAt: null } });

      await callback(job, envelope(job, workerResult()));

      expect(await prisma.bodyMetrics.count({ where: { userId: who.id } })).toBe(0);
      expect(await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject(
        {
          status: 'FAILED',
          errorCode: 'CONSENT_REVOKED',
        },
      );
    });

    it('deleting the body metrics cancels the scan, so the numbers do not come back', async () => {
      const who = await account('delete-midscan');
      await prisma.bodyMetrics.create({ data: { userId: who.id, height: 170, source: 'manual' } });
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });

      await request(app.getHttpServer())
        .delete(`${API}/users/me/body-metrics`)
        .set('Authorization', `Bearer ${who.token}`)
        .expect(204);
      await callback(job, envelope(job, workerResult()));

      expect(await prisma.bodyMetrics.count({ where: { userId: who.id } })).toBe(0);
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
        'FAILED',
      );
    });

    it('a deleted account that gets a result is not written to (no foreign-key crash, job still ends)', async () => {
      const who = await account('gone');
      const res = await detect(who).expect(202);
      const job = await prisma.processingJob.findUniqueOrThrow({
        where: { id: res.body.data.jobId },
      });
      await prisma.refreshToken.deleteMany({ where: { userId: who.id } });
      await prisma.user.delete({ where: { id: who.id } });

      await callback(job, envelope(job, workerResult()));

      expect(await prisma.bodyMetrics.count({ where: { userId: who.id } })).toBe(0);
      expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
        'FAILED',
      );
    });
  });
});
