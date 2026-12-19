import * as crypto from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { PUSH_TRANSPORT, type PushEnvelope } from '../src/modules/notification/push/push.transport';
import { bearer, createAuditApp, type AuditApp, type AuditUser } from './support/audit-app';
import { captureLogs, type LogCapture } from './support/log-capture';
import { SESSION_TOKEN_KEYS, expectNoSecrets, findSecretKeys } from './support/secrets';

/**
 * Data-isolation audit (SECURITY.md §4.2, NFR-14): consumer-private body data, credentials and
 * tokens stay out of logs, responses, job payloads, Socket.io payloads and push messages. One user
 * is driven through every route that takes or returns such data while the process output is
 * captured, then each channel is inspected.
 */
const DOMAIN = '@e2e-isolation.test';
const API = '/api/v1';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';

// Distinctive values: any occurrence in a log, payload or push is this user's measurements.
const METRICS = { height: 187.31, weight: 73.77, chest: 101.13, waist: 88.21, hips: 99.17 };
const CANARIES = Object.values(METRICS).map(String);
const PUSH_TOKEN = 'ExponentPushToken[isolation-canary-xxxxxxxx]';
const GOOGLE_ENC = { access: 'ENC-ISOLATION-ACCESS-TOKEN', refresh: 'ENC-ISOLATION-REFRESH-TOKEN' };

interface Recorded {
  readonly label: string;
  readonly body: unknown;
  readonly allowKeys?: readonly string[];
}

describe('Data isolation (e2e)', () => {
  let ctx: AuditApp;
  let db: PrismaService;
  let owner: AuditUser;
  let logs: LogCapture;
  let sessionAfterLogin: { accessToken: string; refreshToken: string };
  let vendorApiKey = '';
  const recorded: Recorded[] = [];
  const envelopes: PushEnvelope[] = [];
  const socketPayloads: Array<{ event: string; payload: unknown }> = [];
  let socket: Socket;

  beforeAll(async () => {
    logs = captureLogs();
    ctx = await createAuditApp(DOMAIN, {
      realtime: true,
      configure: (builder) =>
        builder.overrideProvider(PUSH_TRANSPORT).useValue({
          send: async (sent: readonly PushEnvelope[]) => {
            envelopes.push(...sent);
            return sent.map(() => ({ status: 'ok' as const }));
          },
        }),
    });
    db = ctx.prisma;
    owner = await ctx.newUser('owner');

    socket = io(ctx.baseUrl, {
      transports: ['websocket'],
      auth: { token: owner.accessToken },
      reconnection: false,
    });
    socket.onAny((event: string, payload: unknown) => socketPayloads.push({ event, payload }));
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });

    const call = async (
      label: string,
      method: 'get' | 'put' | 'post' | 'delete' | 'patch',
      path: string,
      body?: object,
      allowKeys?: readonly string[],
    ): Promise<{ status: number; body: unknown }> => {
      const req = ctx.http()[method](`${API}${path}`).set(bearer(owner));
      const res = await (body ? req.send(body) : req);
      recorded.push({ label, body: res.body, allowKeys });
      return { status: res.status, body: res.body };
    };

    await call('PUT consent', 'put', '/users/me/consents/body-data', { granted: true });
    await call('PUT body-metrics', 'put', '/users/me/body-metrics', METRICS);
    // Error paths that carry the same values: a rejected write must not echo or log them either.
    await call('PUT body-metrics (unknown key)', 'put', '/users/me/body-metrics', {
      ...METRICS,
      shoeSize: 44,
    });
    await call('PUT body-metrics (out of range)', 'put', '/users/me/body-metrics', {
      ...METRICS,
      height: 9999,
    });
    await call('POST /avatar', 'post', '/avatar');
    await call('PUT preferences', 'put', '/users/me/preferences', { preferredStyles: ['CASUAL'] });
    await call('POST push-token', 'post', '/notifications/push-tokens', {
      token: PUSH_TOKEN,
      platform: 'IOS',
    });
    await db.calendarConnection.create({
      data: {
        userId: owner.id,
        accessTokenEnc: GOOGLE_ENC.access,
        refreshTokenEnc: GOOGLE_ENC.refresh,
        tokenExpiresAt: new Date(Date.now() + 3_600_000),
        scope: 'calendar',
      },
    });
    await db.garment.create({
      data: {
        userId: owner.id,
        status: 'READY',
        category: 'TOP',
        originalImageKey: `users/${owner.id}/garments/g/original.jpg`,
        processedImageKey: `users/${owner.id}/garments/g/processed.webp`,
      },
    });

    for (const [label, path] of [
      ['GET /users/me', '/users/me'],
      ['GET body-metrics', '/users/me/body-metrics'],
      ['GET preferences', '/users/me/preferences'],
      ['GET data-export', '/users/me/data-export'],
      ['GET avatar', '/avatar'],
      ['GET garments', '/wardrobe/garments'],
      ['GET stats', '/wardrobe/stats'],
      ['GET analysis', '/wardrobe/analysis'],
      ['GET outfits', '/outfits'],
      ['GET jobs', '/jobs'],
      ['GET calendar events', '/calendar/events'],
      ['GET google sync status', '/calendar/sync/google'],
      ['GET schedule', `/schedule?from=2030-01-01&to=2030-01-31`],
    ] as const) {
      await call(label, 'get', path);
    }
    await call('POST data-export', 'post', '/users/me/data-export');

    // A vendor admin is still the owner of consumer data: the vendor routes must carry none of it.
    await db.user.update({ where: { id: owner.id }, data: { isVerified: true } });
    await call('POST vendors/register', 'post', '/vendors/register', {
      name: 'Isolation Vendor',
      contactEmail: `vendor${DOMAIN}`,
    });
    await call('GET vendors/me', 'get', '/vendors/me');
    // The one route that hands out a secret: the key is its documented answer, once.
    const minted = await call(
      'POST vendors/me/api-keys',
      'post',
      '/vendors/me/api-keys',
      undefined,
      ['apikey'],
    );
    vendorApiKey = (minted.body as { data?: { apiKey?: string } }).data?.apiKey ?? '';
    // The catalog routes (BL-057) answer with vendor product data only: seed one item and read it.
    const { vendorId } = await db.vendorMember.findUniqueOrThrow({
      where: { userId: owner.id },
      select: { vendorId: true },
    });
    const catalogItem = await db.catalogItem.create({
      data: {
        vendorId,
        name: 'Isolation shirt',
        category: 'TOP',
        price: '20.00',
        productUrl: 'https://shop.example/iso',
        imageKey: `vendors/${vendorId}/catalog/iso/original.jpg`,
      },
      select: { id: true },
    });
    await call('GET vendors/me/catalog', 'get', '/vendors/me/catalog');
    await call('GET vendors/me/catalog/:id', 'get', `/vendors/me/catalog/${catalogItem.id}`);

    // The auth routes legitimately return the caller's own session tokens: only those keys are allowed.
    const login = await ctx
      .http()
      .post(`${API}/auth/login`)
      .send({ email: owner.email, password: owner.password });
    recorded.push({ label: 'POST /auth/login', body: login.body, allowKeys: SESSION_TOKEN_KEYS });
    sessionAfterLogin = {
      accessToken: login.body.data.accessToken as string,
      refreshToken: login.body.data.refreshToken as string,
    };
    const refreshed = await ctx
      .http()
      .post(`${API}/auth/refresh`)
      .send({ refreshToken: sessionAfterLogin.refreshToken });
    recorded.push({
      label: 'POST /auth/refresh',
      body: refreshed.body,
      allowKeys: SESSION_TOKEN_KEYS,
    });

    // The worker finishes the avatar: its signed callback result goes out over the socket and as a push.
    const job = await db.processingJob.findFirstOrThrow({
      where: { userId: owner.id, type: 'avatar:generate' },
    });
    const rawBody = JSON.stringify({
      contractVersion: '1.1.0',
      jobId: job.id,
      type: 'avatar:generate',
      status: 'COMPLETED',
      entityId: job.entityId,
      result: {
        meshKey: `users/${owner.id}/avatar/${job.entityId}/model.glb`,
        thumbnailKey: `users/${owner.id}/avatar/${job.entityId}/thumb.webp`,
        polyCount: 15000,
        fileSizeBytes: 2_400_000,
        photosDeleted: true,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-isolation@1.0.0',
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = crypto
      .createHmac('sha256', INTERNAL_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');
    await ctx
      .http()
      .post(`/internal/jobs/${job.id}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signature)
      .send(rawBody)
      .expect(200);
    await vi.waitFor(() => {
      expect(socketPayloads.some((m) => m.event === 'job:completed')).toBe(true);
      expect(envelopes.length).toBeGreaterThan(0);
    });
  });

  afterAll(async () => {
    socket?.disconnect();
    logs?.stop();
    await db?.vendor.deleteMany({ where: { contactEmail: { contains: DOMAIN } } });
    await ctx?.cleanup();
    await ctx?.close();
  });

  /** Every secret VALUE this account owns, read back from the database. */
  async function secretValues(): Promise<string[]> {
    const user = await db.user.findUniqueOrThrow({ where: { id: owner.id } });
    const hashes = await db.refreshToken.findMany({ where: { userId: owner.id } });
    const vendor = await db.vendor.findFirst({
      where: { contactEmail: { contains: DOMAIN } },
      select: { apiKeyHash: true },
    });
    return [
      user.passwordHash ?? '',
      ...hashes.map((h) => h.tokenHash),
      owner.refreshToken,
      sessionAfterLogin.refreshToken,
      PUSH_TOKEN,
      GOOGLE_ENC.access,
      GOOGLE_ENC.refresh,
      vendorApiKey,
      vendor?.apiKeyHash ?? '',
    ];
  }

  describe('the secrets walker', () => {
    it('flags credential keys at any depth, case-insensitively, except the allowed ones', () => {
      const planted = {
        data: { user: { id: '1', PasswordHash: 'x' }, items: [{ nested: { pushToken: 't' } }] },
        accessToken: 'a',
      };
      expect(findSecretKeys(planted)).toEqual([
        'data.user.PasswordHash',
        'data.items[0].nested.pushToken',
        'accessToken',
      ]);
      expect(findSecretKeys(planted, SESSION_TOKEN_KEYS)).toEqual([
        'data.user.PasswordHash',
        'data.items[0].nested.pushToken',
      ]);
    });
  });

  describe('responses', () => {
    it('never carry a credential key or a stored secret value', async () => {
      const values = await secretValues();
      expect(recorded.length).toBeGreaterThan(15);
      for (const r of recorded) {
        // An auth route hands back the caller's own session token: that value is its documented answer.
        const own = r.allowKeys
          ? values.filter(
              (v) =>
                v !== owner.refreshToken &&
                v !== sessionAfterLogin.refreshToken &&
                v !== vendorApiKey,
            )
          : values;
        expectNoSecrets(r.label, r.body, { allowKeys: r.allowKeys, values: own });
      }
    });

    it('answered the routes that were driven (the walk saw real data, not 401s)', () => {
      const status = (label: string): unknown =>
        (recorded.find((r) => r.label === label)?.body as { success?: boolean } | undefined)
          ?.success;
      expect(status('PUT body-metrics')).toBe(true);
      expect(status('GET body-metrics')).toBe(true);
      expect(status('GET google sync status')).toBe(true);
      expect(status('GET avatar')).toBe(true);
      expect(status('POST vendors/register')).toBe(true);
      expect(status('GET vendors/me')).toBe(true);
      expect(status('POST vendors/me/api-keys')).toBe(true);
      expect(status('GET vendors/me/catalog')).toBe(true);
      expect(status('GET vendors/me/catalog/:id')).toBe(true);
      expect(vendorApiKey).toMatch(/^srd_/);
    });

    it('keep the account owner and the body measurements out of the vendor routes', () => {
      const vendorLabels = [
        'POST vendors/register',
        'GET vendors/me',
        'POST vendors/me/api-keys',
        'GET vendors/me/catalog',
        'GET vendors/me/catalog/:id',
      ];
      for (const label of vendorLabels) {
        const body = JSON.stringify(recorded.find((r) => r.label === label)?.body);
        expect(body, label).toContain('"success":true');
        expect(body, `${label} names the owner`).not.toContain(owner.id);
        for (const canary of CANARIES) expect(body, `${label} has ${canary}`).not.toContain(canary);
      }
    });

    it('do not echo the measurements back from the rejected writes', () => {
      for (const label of ['PUT body-metrics (unknown key)', 'PUT body-metrics (out of range)']) {
        const body = JSON.stringify(recorded.find((r) => r.label === label)?.body);
        expect(body, label).toContain('VALIDATION_ERROR');
        for (const canary of CANARIES.filter((c) => c !== String(METRICS.height))) {
          expect(body, `${label} echoes ${canary}`).not.toContain(canary);
        }
      }
    });
  });

  describe('logs', () => {
    it('are really captured: the request log and the redaction are visible', () => {
      const text = logs.text();
      expect(text).toContain(`${API}/users/me/body-metrics`);
      expect(text).toContain('"authorization":"[Redacted]"');
    });

    it('never contain a measurement, even from the rejected writes', () => {
      const text = logs.text();
      for (const canary of CANARIES) expect(text, `log contains ${canary}`).not.toContain(canary);
    });

    it('never contain a password, a token, a push token or a stored Google token', async () => {
      const text = logs.text();
      const leaks = [
        owner.password,
        owner.accessToken,
        owner.refreshToken,
        sessionAfterLogin.accessToken,
        sessionAfterLogin.refreshToken,
        PUSH_TOKEN,
        GOOGLE_ENC.access,
        GOOGLE_ENC.refresh,
        ...(await secretValues()).filter((v) => v.length >= 8),
      ].filter((v) => text.includes(v));
      expect(leaks.map((v) => `${v.slice(0, 8)}...`)).toEqual([]);
    });

    it('never contain the OAuth code or state of the Google consent redirect', async () => {
      // The browser lands here with a single-use authorization code and the signed state in the URL.
      const capture = captureLogs();
      try {
        const res = await ctx
          .http()
          .get(
            `${API}/calendar/sync/google/callback?code=OAUTH-CODE-CANARY&state=OAUTH-STATE-CANARY`,
          );
        expect(res.status).toBe(302);
        const text = capture.text();
        expect(text, 'the redirect request was logged at all').toContain(
          `${API}/calendar/sync/google/callback`,
        );
        expect(text).not.toContain('OAUTH-CODE-CANARY');
        expect(text).not.toContain('OAUTH-STATE-CANARY');
      } finally {
        capture.stop();
      }
    });

    it('never contain a measurement when a database call fails with an argument echo', async () => {
      // A Prisma validation error quotes the call arguments, values included. Make one happen on
      // the body-metrics write and look at what the global exception filter logs for the 500.
      const capture = captureLogs();
      const original = db.bodyMetrics.upsert.bind(db.bodyMetrics);
      const spy = vi
        .spyOn(db.bodyMetrics, 'upsert')
        .mockImplementation(((args: { create: Record<string, unknown> }) =>
          original({ ...args, create: { ...args.create, notAColumn: 1 } } as never)) as never);
      const marker = { ...METRICS, height: 188.43, chest: 102.57 };
      try {
        const res = await ctx
          .http()
          .put(`${API}/users/me/body-metrics`)
          .set(bearer(owner))
          .send(marker);
        expect(res.status).toBe(500);
        expect(res.body.error.message).toBe('Internal server error');
        const text = capture.text();
        expect(text, 'the 500 was logged at all').toContain(
          'PUT /api/v1/users/me/body-metrics -> 500',
        );
        for (const value of ['188.43', '102.57']) {
          expect(text, `log contains ${value}`).not.toContain(value);
        }
      } finally {
        spy.mockRestore();
        capture.stop();
      }
    });
  });

  describe('jobs, sockets and pushes', () => {
    it('keeps the measurements in the avatar:generate payload only, as the contract documents', async () => {
      const jobs = await db.processingJob.findMany({ where: { userId: owner.id } });
      const avatarJob = jobs.find((j) => j.type === 'avatar:generate');
      expect(avatarJob?.payload).toEqual({
        avatarId: avatarJob?.entityId,
        measurements: {
          heightCm: METRICS.height,
          chestCm: METRICS.chest,
          waistCm: METRICS.waist,
          hipsCm: METRICS.hips,
        },
        skinTone: null,
        bodyPhotoKeys: null,
        // Contract 1.3.0: the stated height repeats measurements.heightCm in the measurements flow.
        declaredHeightCm: METRICS.height,
      });
      for (const job of jobs.filter((j) => j.type !== 'avatar:generate')) {
        const text = JSON.stringify([job.payload, job.result]);
        for (const canary of CANARIES)
          expect(text, `${job.type} carries ${canary}`).not.toContain(canary);
      }
    });

    it('sends the socket only a hint: the job and the avatar id, no measurement and no storage key', () => {
      const completed = socketPayloads.filter((m) => m.event === 'job:completed');
      expect(completed).toHaveLength(1);
      const text = JSON.stringify(socketPayloads);
      for (const canary of CANARIES) expect(text, canary).not.toContain(canary);
      expect(text).not.toMatch(/meshKey|thumbnailKey|\.glb|users\//);
      expect(completed[0]?.payload).toMatchObject({ type: 'avatar:generate' });
    });

    it('pushes the phone only generic words and a type and id', () => {
      expect(envelopes.length).toBeGreaterThan(0);
      const text = JSON.stringify(envelopes);
      for (const canary of CANARIES) expect(text, canary).not.toContain(canary);
      expect(text).not.toMatch(/meshKey|thumbnailKey|\.glb|users\//);
      for (const e of envelopes) {
        expect(Object.keys(e.data ?? {}).sort()).toEqual(['targetId', 'type']);
        expect(e.to).toBe(PUSH_TOKEN);
      }
    });
  });
});
