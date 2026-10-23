import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  dataExportFileSchema,
  dataExportStatusResponseSchema,
  type DataExportFile,
  type DataExportStatusResponse,
} from '@serendeva/types';
import type { Job } from 'bullmq';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT, StorageService } from '../src/infrastructure/storage/storage.service';
import { UserExportHandler } from '../src/modules/platform/handlers/user-export.handler';
import { UserPurgeHandler } from '../src/modules/platform/handlers/user-purge.handler';

const DOMAIN = '@e2e-data-export.test';
const URL_EXPORT = '/api/v1/users/me/data-export';
const PASSWORD = 'SecureP@ss123';
const TOMBSTONE_SECRET = 'e2e-export-tombstone-secret-0123456789';
const DAY = 86_400_000;
const WAIT = { timeout: 15_000, interval: 100 } as const;

interface Account {
  id: string;
  email: string;
  token: string;
  label: string;
  refreshToken: string;
}

/** An in-memory stand-in for the R2 bucket: the S3 client's `send`, plus a tiny HTTP server for signed GETs. */
class FakeBucket {
  readonly objects = new Map<string, string>();
  isDown = false;
  gate: Promise<void> | null = null;
  server: Server | undefined;
  name = '';

  keys(prefix = ''): string[] {
    return [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  async send(command: unknown): Promise<unknown> {
    if (command instanceof PutObjectCommand) {
      if (this.isDown) throw new Error('R2 is unreachable');
      await this.gate;
      this.objects.set(
        String(command.input.Key),
        Buffer.from(command.input.Body as Uint8Array).toString('utf8'),
      );
      return {};
    }
    if (command instanceof DeleteObjectCommand) {
      this.objects.delete(String(command.input.Key));
      return {};
    }
    if (command instanceof DeleteObjectsCommand) {
      for (const { Key } of command.input.Delete?.Objects ?? []) this.objects.delete(String(Key));
      return {};
    }
    if (command instanceof ListObjectsV2Command) {
      const prefix = command.input.Prefix ?? '';
      return {
        Contents: this.keys(prefix).map((Key) => ({ Key, LastModified: new Date() })),
        IsTruncated: false,
      };
    }
    throw new Error(
      `FakeBucket: unexpected command ${String((command as object).constructor.name)}`,
    );
  }
}

// Requires local Postgres + Redis (docker compose up -d postgres redis). R2 is an in-memory fake that
// also answers signed GETs over HTTP, and the real `platform` queue worker runs the export jobs.
describe('Data export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const bucket = new FakeBucket();
  let seq = 0;
  const previous = {
    worker: process.env.PLATFORM_WORKER_ENABLED,
    secret: process.env.TOMBSTONE_HMAC_SECRET,
  };
  const tombstones: string[] = [];

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (a: Account): { Authorization: string } => ({
    Authorization: `Bearer ${a.token}`,
  });
  const start = (a: Account): request.Test => http().post(URL_EXPORT).set(bearer(a));
  const latest = (a: Account): request.Test => http().get(URL_EXPORT).set(bearer(a));
  const status = async (a: Account): Promise<DataExportStatusResponse> =>
    dataExportStatusResponseSchema.parse((await latest(a).expect(200)).body.data);

  /** The job as BullMQ hands it to the handler. */
  const jobFor = (exportId: string, attemptsMade = 0): Job =>
    ({
      name: 'user:export',
      attemptsMade,
      opts: { attempts: 3 },
      data: { data: { exportId } },
    }) as unknown as Job;

  beforeAll(async () => {
    process.env.PLATFORM_WORKER_ENABLED = 'true';
    process.env.TOMBSTONE_HMAC_SECRET = TOMBSTONE_SECRET;
    bucket.server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      const body = bucket.objects.get(path.replace(`/${bucket.name}/`, ''));
      res.writeHead(body === undefined ? 404 : 200, { 'content-type': 'application/json' });
      res.end(body ?? '');
    });
    await new Promise<void>((resolve) => bucket.server?.listen(0, '127.0.0.1', resolve));
    const port = (bucket.server.address() as AddressInfo).port;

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
          bucket.name = config.get<string>('storage.bucket') ?? '';
          const client = new S3Client({
            region: 'auto',
            endpoint: `http://127.0.0.1:${port}`,
            credentials: { accessKeyId: 'e2e', secretAccessKey: 'e2e' },
            forcePathStyle: true,
          });
          client.send = ((command: unknown) =>
            bucket.send(command)) as unknown as typeof client.send;
          return client;
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  beforeEach(() => {
    bucket.objects.clear();
    bucket.isDown = false;
    bucket.gate = null;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    const users = await prisma.user.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { id: true },
    });
    await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.deletedAccount.deleteMany({ where: { emailHash: { in: tombstones.splice(0) } } });
  });

  afterAll(async () => {
    await app?.close();
    await new Promise<void>((resolve) => bucket.server?.close(() => resolve()));
    for (const [name, value] of [
      ['PLATFORM_WORKER_ENABLED', previous.worker],
      ['TOMBSTONE_HMAC_SECRET', previous.secret],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  async function newAccount(label: string): Promise<Account> {
    const email = `${label}${Date.now()}-${++seq}${DOMAIN}`.toLowerCase();
    tombstones.push(
      createHmac('sha256', TOMBSTONE_SECRET).update(email.toLowerCase()).digest('hex'),
    );
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, firstName: `First${label}`, lastName: `Last${label}` })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const cookie = String(res.headers['set-cookie'] ?? '');
    const refreshToken =
      (res.body.data.refreshToken as string | undefined) ??
      /serendeva_rt=([^;]+)/.exec(cookie)?.[1] ??
      'REFRESH-NOT-FOUND';
    return { id, email, token: res.body.data.accessToken as string, label, refreshToken };
  }

  /** Data in every section, plus every kind of secret the file must never carry. */
  async function seed(a: Account): Promise<void> {
    const { label, id: userId } = a;
    await prisma.user.update({ where: { id: userId }, data: { bodyDataConsentAt: new Date() } });
    await prisma.bodyMetrics.create({ data: { userId, height: 171.5, waist: 80 } });
    await prisma.avatar.create({
      data: { userId, status: 'READY', meshKey: `users/${userId}/avatar/a1/mesh.glb` },
    });
    await prisma.userPreference.create({
      data: { userId, key: 'preferred_styles', value: ['CASUAL'] },
    });
    const garment = await prisma.garment.create({
      data: {
        userId,
        name: `Garment-${label}`,
        status: 'READY',
        category: 'TOP',
        originalImageKey: `users/${userId}/garments/g1/original.jpg`,
        processedImageKey: `users/${userId}/garments/g1/processed.png`,
        wearCount: 3,
        metadata: { create: { lengthCm: 70, sizeLabel: 'M' } },
        asset3D: { create: { meshKey: `users/${userId}/garments/g1/model.glb` } },
      },
    });
    const outfit = await prisma.outfit.create({
      data: {
        userId,
        name: `Outfit-${label}`,
        items: { create: [{ garmentId: garment.id, category: 'TOP' }] },
      },
    });
    await prisma.outfitHistory.create({ data: { userId, outfitId: outfit.id, rating: 4 } });
    const event = await prisma.calendarEvent.create({
      data: { userId, title: `Event-${label}`, startAt: new Date('2026-11-01T10:00:00Z') },
    });
    await prisma.outfitSchedule.create({
      data: {
        userId,
        outfitId: outfit.id,
        date: new Date('2026-11-01'),
        calendarEventId: event.id,
      },
    });
    await prisma.calendarConnection.create({
      data: {
        userId,
        accessTokenEnc: `ENC-ACCESS-${label}`,
        refreshTokenEnc: `ENC-REFRESH-${label}`,
        tokenExpiresAt: new Date(Date.now() + DAY),
        scope: `SCOPE-${label}`,
        lastSyncedAt: new Date(),
      },
    });
    await prisma.oAuthAccount.create({
      data: { userId, provider: 'google', providerAccountId: `GOOGLE-SUB-${label}` },
    });
    await prisma.pushToken.create({
      data: { userId, token: `ExponentPushToken[PUSH-${label}]`, platform: 'IOS' },
    });
    await prisma.authEvent.create({
      data: {
        userId,
        type: 'PASSWORD_RESET',
        ip: `203.0.113.${label.charCodeAt(0)}`,
        userAgent: `UA-SENTINEL-${label}`,
      },
    });
    await prisma.processingJob.create({
      data: {
        userId,
        type: 'garment:process',
        status: 'COMPLETED',
        contractVersion: '1.2.0',
        payload: { secret: `PAYLOAD-SENTINEL-${label}` },
        result: { secret: `RESULT-SENTINEL-${label}` },
        completedAt: new Date(),
      },
    });
  }

  /** Starts an export and waits for the platform worker to finish it. */
  async function exportReady(
    a: Account,
  ): Promise<{ file: DataExportFile; text: string; url: string }> {
    await start(a).expect(202);
    let url = '';
    await vi.waitFor(async () => {
      const current = await status(a);
      expect(current.status).toBe('READY');
      url = current.downloadUrl ?? '';
    }, WAIT);
    const text = await (await fetch(url)).text();
    return { file: dataExportFileSchema.parse(JSON.parse(text)), text, url };
  }

  it('refuses callers without a token', async () => {
    await http().post(URL_EXPORT).expect(401);
    await http().get(URL_EXPORT).expect(401);
  });

  it('is a 404 until the caller asks for an export', async () => {
    const a = await newAccount('A');
    const res = await latest(a).expect(404);
    expect(res.body.error.code).toBe('EXPORT_NOT_FOUND');
  });

  it('runs end to end: 202, the job writes the file, a 1-hour link downloads valid JSON', async () => {
    const a = await newAccount('A');
    await seed(a);

    const started = await start(a).expect(202);
    expect(dataExportStatusResponseSchema.parse(started.body.data)).toMatchObject({
      status: 'PENDING',
      downloadUrl: null,
    });
    const exportId = started.body.data.id as string;

    let ready!: DataExportStatusResponse;
    await vi.waitFor(async () => {
      ready = await status(a);
      expect(ready.status).toBe('READY');
    }, WAIT);

    // The record keeps a key, the response a signed link, and exactly one file exists under the user's folder.
    const key = `tmp/exports/${a.id}/${exportId}.json`;
    expect(bucket.keys(`tmp/exports/${a.id}/`)).toEqual([key]);
    const row = await prisma.dataExport.findUniqueOrThrow({ where: { id: exportId } });
    expect(row.objectKey).toBe(key);
    expect(Date.parse(ready.expiresAt ?? '') - Date.parse(ready.readyAt ?? '')).toBe(7 * DAY);
    expect(ready.downloadUrl).toContain('X-Amz-Expires=3600');
    expect(Object.keys(ready).sort()).toEqual(
      ['downloadUrl', 'expiresAt', 'id', 'readyAt', 'requestedAt', 'status'], // no object key
    );

    const downloaded = await fetch(ready.downloadUrl ?? '');
    expect(downloaded.status).toBe(200);
    const file = dataExportFileSchema.parse(await downloaded.json());
    expect(file).toMatchObject({
      exportVersion: 1,
      truncated: [],
      user: {
        id: a.id,
        email: a.email,
        firstName: 'FirstA',
        linkedAccounts: [{ provider: 'google' }],
      },
      consents: { bodyData: { granted: true } },
      bodyMetrics: { height: 171.5, waist: 80, source: 'manual' },
      avatar: { status: 'READY' },
      preferences: [{ key: 'preferred_styles', value: ['CASUAL'] }],
      calendarConnection: { provider: 'google' },
    });
    expect(file.garments).toHaveLength(1);
    expect(file.garments[0]).toMatchObject({
      name: 'Garment-A',
      wearCount: 3,
      originalImageKey: `users/${a.id}/garments/g1/original.jpg`,
      measurements: { lengthCm: 70, sizeLabel: 'M' },
      model3d: { meshKey: `users/${a.id}/garments/g1/model.glb` },
    });
    expect(file.outfits[0]?.items).toHaveLength(1);
    expect(file.outfitHistory).toHaveLength(1);
    expect(file.outfitSchedules[0]?.date).toBe('2026-11-01');
    expect(file.calendarEvents[0]?.title).toBe('Event-A');
    expect(file.authEvents.map((event) => event.type).sort()).toEqual([
      'EMAIL_VERIFICATION',
      'PASSWORD_RESET',
    ]);
    for (const event of file.authEvents) {
      expect(Object.keys(event).sort()).toEqual(['consumedAt', 'requestedAt', 'type']); // no ip, no user agent
    }
    expect(file.processingJobs[0]).toMatchObject({ type: 'garment:process', status: 'COMPLETED' });
  });

  describe('privacy', () => {
    it('never contains credentials, push tokens, Google tokens, other accounts or body photos', async () => {
      const a = await newAccount('A');
      const b = await newAccount('B');
      await seed(a);
      await seed(b);
      const owner = await prisma.user.findUniqueOrThrow({
        where: { id: a.id },
        select: { passwordHash: true },
      });
      const sessions = await prisma.refreshToken.findMany({
        where: { userId: a.id },
        select: { tokenHash: true },
      });
      expect(owner.passwordHash, 'positive control: the account has a password hash').toBeTruthy();
      expect(sessions.length, 'positive control: the account has a session').toBeGreaterThan(0);

      const { text, file } = await exportReady(a);

      const mustNotAppear = [
        owner.passwordHash ?? 'x',
        'argon2',
        a.refreshToken,
        ...sessions.map((s) => s.tokenHash),
        'ExponentPushToken',
        'PUSH-A',
        'ENC-ACCESS',
        'ENC-REFRESH',
        'SCOPE-A',
        'GOOGLE-SUB',
        '203.0.113.',
        'UA-SENTINEL',
        'PAYLOAD-SENTINEL',
        'RESULT-SENTINEL',
        'body-photos',
        // everything of the other account
        b.id,
        b.email,
        'FirstB',
        'Garment-B',
        'Outfit-B',
        'Event-B',
      ];
      for (const needle of mustNotAppear)
        expect(text, `file contains ${needle}`).not.toContain(needle);

      const names = new Set<string>();
      const walk = (value: unknown): void => {
        if (Array.isArray(value)) value.forEach(walk);
        else if (typeof value === 'object' && value !== null) {
          for (const [name, inner] of Object.entries(value)) {
            names.add(name.toLowerCase());
            walk(inner);
          }
        }
      };
      walk(file);
      for (const name of [
        'passwordhash',
        'tokenhash',
        'token',
        'ip',
        'useragent',
        'payload',
        'result',
      ]) {
        expect(names.has(name), `file has a "${name}" property`).toBe(false);
      }
      expect([...names].filter((name) => name.includes('photo'))).toEqual([]);
      // Positive control for the walk above: it does see property names.
      expect(names.has('originalimagekey')).toBe(true);
      // Image locations are R2 keys, not links.
      expect(text).not.toMatch(/https?:\/\//);
    });

    it('keeps two accounts apart: each file and each status is only the caller own', async () => {
      const a = await newAccount('A');
      const b = await newAccount('B');
      await seed(a);
      await seed(b);

      const fromA = await exportReady(a);
      await latest(b).expect(404); // A's export is not B's
      const fromB = await exportReady(b);

      expect(fromA.file.user.id).toBe(a.id);
      expect(fromB.file.user.id).toBe(b.id);
      expect(fromB.text).not.toContain(a.id);
      expect(fromB.text).not.toContain('Garment-A');
      expect(fromA.text).not.toContain('Garment-B');
      expect(bucket.keys(`tmp/exports/${a.id}/`)).toHaveLength(1);
      expect(bucket.keys(`tmp/exports/${b.id}/`)).toHaveLength(1);
    });
  });

  describe('limits and recovery', () => {
    it('allows one export at a time: a second request while one runs is 409 EXPORT_ALREADY_RUNNING', async () => {
      const a = await newAccount('A');
      let release!: () => void;
      bucket.gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      await start(a).expect(202);
      const second = await start(a).expect(409);
      expect(second.body.error.code).toBe('EXPORT_ALREADY_RUNNING');
      expect((await status(a)).status).toBe('PENDING');

      release();
      await vi.waitFor(async () => expect((await status(a)).status).toBe('READY'), WAIT);
      expect(await prisma.dataExport.count({ where: { userId: a.id } })).toBe(1);
      // Done, so a new one is allowed again.
      await start(a).expect(202);
    });

    it('lets exactly one of two simultaneous requests start (the database allows one pending export)', async () => {
      const a = await newAccount('A');
      let release!: () => void;
      bucket.gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const results = await Promise.all([start(a), start(a), start(a)]);

      expect(results.map((res) => res.status).sort()).toEqual([202, 409, 409]);
      expect(await prisma.dataExport.count({ where: { userId: a.id } })).toBe(1);
      release();
      await vi.waitFor(async () => expect((await status(a)).status).toBe('READY'), WAIT);
      expect(bucket.keys(`tmp/exports/${a.id}/`)).toHaveLength(1);
    });

    it('has the database itself refuse a second pending export for one user, but not a finished one', async () => {
      const a = await newAccount('A');
      const b = await newAccount('B');
      await prisma.dataExport.create({ data: { userId: a.id } });

      await expect(prisma.dataExport.create({ data: { userId: a.id } })).rejects.toThrow(/Unique/i);
      await prisma.dataExport.create({ data: { userId: b.id } }); // another user is unaffected
      await prisma.dataExport.updateMany({ where: { userId: a.id }, data: { status: 'FAILED' } });
      await prisma.dataExport.create({ data: { userId: a.id } }); // a failed one frees the slot
    });

    it('stops the third request in 24 hours with 429, and does not count failed exports', async () => {
      const a = await newAccount('A');
      const recent = new Date(Date.now() - 2 * 3_600_000);
      await prisma.dataExport.createMany({
        data: [
          { userId: a.id, status: 'READY', requestedAt: recent },
          { userId: a.id, status: 'READY', requestedAt: recent },
          // Failed exports and ones older than a day do not use the quota up.
          ...Array.from({ length: 4 }, () => ({
            userId: a.id,
            status: 'FAILED' as const,
            requestedAt: recent,
          })),
          {
            userId: a.id,
            status: 'READY' as const,
            requestedAt: new Date(Date.now() - 26 * 3_600_000),
          },
        ],
      });

      await start(a).expect(202); // the third of the day
      await vi.waitFor(async () => expect((await status(a)).status).toBe('READY'), WAIT);
      const blocked = await start(a).expect(429);
      expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(await prisma.dataExport.count({ where: { userId: a.id, status: 'PENDING' } })).toBe(0);
    });

    it('fails the export, leaves no file, and lets the user ask again when storage is down', async () => {
      const a = await newAccount('A');
      const row = await prisma.dataExport.create({ data: { userId: a.id }, select: { id: true } });
      const handler = app.get(UserExportHandler);
      bucket.isDown = true;

      await expect(handler.handle(jobFor(row.id, 0))).rejects.toThrow('R2 is unreachable');
      expect((await status(a)).status).toBe('PENDING'); // a non-final attempt: BullMQ retries it
      await expect(handler.handle(jobFor(row.id, 2))).rejects.toThrow('R2 is unreachable');

      expect((await status(a)).status).toBe('FAILED');
      expect((await prisma.dataExport.findUniqueOrThrow({ where: { id: row.id } })).errorCode).toBe(
        'EXPORT_FAILED',
      );
      expect(bucket.keys()).toEqual([]);

      bucket.isDown = false;
      const { file } = await exportReady(a);
      expect(file.user.id).toBe(a.id);
    });

    it('times out a stuck export when its owner next asks, and ignores the late job', async () => {
      const a = await newAccount('A');
      const stuck = await prisma.dataExport.create({
        data: { userId: a.id, requestedAt: new Date(Date.now() - 20 * 60_000) },
        select: { id: true },
      });

      const seen = await status(a);
      expect(seen.status).toBe('FAILED');
      expect(
        (await prisma.dataExport.findUniqueOrThrow({ where: { id: stuck.id } })).errorCode,
      ).toBe('TIMED_OUT');
      // A job that wakes up after the timeout must not resurrect it or leave a file behind.
      await expect(app.get(UserExportHandler).handle(jobFor(stuck.id))).resolves.toMatchObject({
        outcome: 'skipped',
      });
      expect(bucket.keys()).toEqual([]);
      expect((await status(a)).status).toBe('FAILED');
      await start(a).expect(202);
    });

    it('a retry after a crash replaces the file instead of adding a second one', async () => {
      const a = await newAccount('A');
      const row = await prisma.dataExport.create({ data: { userId: a.id }, select: { id: true } });
      const handler = app.get(UserExportHandler);
      const storage = app.get(StorageService);
      const upload = storage.putJson.bind(storage);
      // The process dies right after the upload: the file exists, the row never learns about it.
      vi.spyOn(storage, 'putJson').mockImplementationOnce(async (key, json) => {
        await upload(key, json);
        throw new Error('connection lost');
      });

      await expect(handler.handle(jobFor(row.id, 0))).rejects.toThrow('connection lost');
      expect(bucket.keys(`tmp/exports/${a.id}/`)).toHaveLength(1); // written, but never recorded
      await expect(handler.handle(jobFor(row.id, 1))).resolves.toMatchObject({ outcome: 'ready' });

      expect(bucket.keys(`tmp/exports/${a.id}/`)).toEqual([`tmp/exports/${a.id}/${row.id}.json`]);
      // A third delivery of the same job changes nothing: READY is terminal.
      await expect(handler.handle(jobFor(row.id, 1))).resolves.toMatchObject({
        outcome: 'skipped',
      });
      expect(bucket.keys(`tmp/exports/${a.id}/`)).toHaveLength(1);
    });

    it('calls a ready export EXPIRED after its 7 days, with no link', async () => {
      const a = await newAccount('A');
      await prisma.dataExport.create({
        data: {
          userId: a.id,
          status: 'READY',
          objectKey: `tmp/exports/${a.id}/old.json`,
          requestedAt: new Date(Date.now() - 8 * DAY),
          readyAt: new Date(Date.now() - 8 * DAY),
          expiresAt: new Date(Date.now() - DAY),
        },
      });

      expect(await status(a)).toMatchObject({ status: 'EXPIRED', downloadUrl: null });
    });
  });

  describe('account deletion', () => {
    it('purge removes the export files and records of the account, and only of that account', async () => {
      const gone = await newAccount('A');
      const stays = await newAccount('B');
      const { file: goneFile } = await exportReady(gone);
      await exportReady(stays);
      await prisma.user.update({
        where: { id: gone.id },
        data: { isActive: false, deletionRequestedAt: new Date(Date.now() - 31 * DAY) },
      });
      // Positive control: the files and rows are there before the purge.
      expect(goneFile.user.id).toBe(gone.id);
      expect(bucket.keys(`tmp/exports/${gone.id}/`)).toHaveLength(1);
      expect(await prisma.dataExport.count({ where: { userId: gone.id } })).toBe(1);

      await expect(app.get(UserPurgeHandler).purgeUser(gone.id, new Date())).resolves.toBe(true);

      expect(bucket.keys(`tmp/exports/${gone.id}/`)).toEqual([]);
      expect(await prisma.dataExport.count({ where: { userId: gone.id } })).toBe(0);
      expect(bucket.keys(`tmp/exports/${stays.id}/`)).toHaveLength(1);
      expect(await prisma.dataExport.count({ where: { userId: stays.id } })).toBe(1);
    });

    it('writes nothing for an account that asked to be deleted after the export was queued', async () => {
      const a = await newAccount('A');
      const row = await prisma.dataExport.create({ data: { userId: a.id }, select: { id: true } });
      await prisma.user.update({
        where: { id: a.id },
        data: { isActive: false, deletionRequestedAt: new Date() },
      });

      await expect(app.get(UserExportHandler).handle(jobFor(row.id))).resolves.toMatchObject({
        outcome: 'skipped',
      });
      expect(bucket.keys()).toEqual([]);
      expect((await prisma.dataExport.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
        'FAILED',
      );
    });
  });
});
