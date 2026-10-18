import type { INestApplication } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

const DOMAIN = '@e2e-user.test';
const BODY_METRIC_KEYS = [
  'height',
  'weight',
  'chest',
  'waist',
  'hips',
  'shoulderWidth',
  'armLength',
  'inseam',
  'neckCirc',
  'footLength',
  'footWidth',
  'bodyMetrics',
];

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('User (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (token: string): { Authorization: string } => ({
    Authorization: `Bearer ${token}`,
  });

  async function registerAndLogin(): Promise<{ token: string; email: string }> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    return { token: res.body.data.accessToken as string, email };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Register/user routes are @Throttle'd at 5-20/60s; this suite exceeds that from one loopback client.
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
    const where = { user: { email: { contains: DOMAIN } } };
    await prisma.bodyMetrics.deleteMany({ where });
    await prisma.refreshToken.deleteMany({ where });
    await prisma.authEvent.deleteMany({ where });
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  it('rejects unauthenticated calls', async () => {
    await http().get('/api/v1/users/me').expect(401);
    await http().put('/api/v1/users/me/body-metrics').send({ height: 175 }).expect(401);
  });

  it('returns the profile with bodyDataConsent=false and no body-metric keys', async () => {
    const { token, email } = await registerAndLogin();
    const res = await http().get('/api/v1/users/me').set(bearer(token)).expect(200);
    expect(res.body.data).toMatchObject({ email, bodyDataConsent: false, skinTone: null });
    for (const key of BODY_METRIC_KEYS) expect(res.body.data).not.toHaveProperty(key);
  });

  it('PATCH updates names and skin tone but ignores role/email/isVerified', async () => {
    const { token, email } = await registerAndLogin();
    const res = await http()
      .patch('/api/v1/users/me')
      .set(bearer(token))
      .send({
        firstName: 'Grace',
        skinTone: '#aabbcc',
        role: 'ADMIN',
        isVerified: true,
        email: `taken${DOMAIN}`,
      })
      .expect(200);
    expect(res.body.data).toMatchObject({
      email,
      firstName: 'Grace',
      skinTone: '#aabbcc',
      role: 'CONSUMER',
      isVerified: false,
    });
  });

  it('PATCH with an empty body leaves the profile unchanged', async () => {
    const { token } = await registerAndLogin();
    const before = await http().get('/api/v1/users/me').set(bearer(token)).expect(200);
    const res = await http().patch('/api/v1/users/me').set(bearer(token)).send({}).expect(200);
    expect(res.body.data).toEqual(before.body.data);
  });

  it('walks the consent lifecycle: blocked, granted, written, revoked, still readable and deletable', async () => {
    const { token } = await registerAndLogin();
    const put = (body: Record<string, unknown>): request.Test =>
      http().put('/api/v1/users/me/body-metrics').set(bearer(token)).send(body);

    const blocked = await put({ height: 175 }).expect(403);
    expect(blocked.body.error.code).toBe('CONSENT_REQUIRED');

    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: true })
      .expect(200);

    const created = await put({ height: 175, waist: 80 }).expect(200);
    expect(created.body.data).toMatchObject({
      height: 175,
      waist: 80,
      source: 'manual',
      confidence: null,
    });

    const cleared = await put({ waist: null }).expect(200);
    expect(cleared.body.data).toMatchObject({ height: 175, waist: null });

    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: false })
      .expect(200);
    const afterRevoke = await put({ height: 176 }).expect(403);
    expect(afterRevoke.body.error.code).toBe('CONSENT_REQUIRED');

    const read = await http().get('/api/v1/users/me/body-metrics').set(bearer(token)).expect(200);
    expect(read.body.data.height).toBe(175);

    await http().delete('/api/v1/users/me/body-metrics').set(bearer(token)).expect(204);
    const gone = await http().get('/api/v1/users/me/body-metrics').set(bearer(token)).expect(404);
    expect(gone.body.error.code).toBe('BODY_METRICS_NOT_FOUND');
  });

  it('blocks consent grant and body-data writes for a deactivated (pending-deletion) account', async () => {
    const { token, email } = await registerAndLogin();
    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: true })
      .expect(200);
    await prisma.user.update({ where: { email }, data: { isActive: false } });

    const write = await http()
      .put('/api/v1/users/me/body-metrics')
      .set(bearer(token))
      .send({ height: 175 })
      .expect(403);
    expect(write.body.error.code).toBe('ACCOUNT_DEACTIVATED');

    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: false })
      .expect(200);
    const regrant = await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: true })
      .expect(403);
    expect(regrant.body.error.code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('validation failures persist nothing', async () => {
    const { token } = await registerAndLogin();
    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: true })
      .expect(200);
    for (const body of [
      {},
      { height: -1 },
      { height: '175' },
      { height: 175, source: 'scan' },
      { height: null },
    ]) {
      const res = await http()
        .put('/api/v1/users/me/body-metrics')
        .set(bearer(token))
        .send(body)
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    await http().get('/api/v1/users/me/body-metrics').set(bearer(token)).expect(404);
  });

  it("never exposes one user's metrics to another", async () => {
    const a = await registerAndLogin();
    const b = await registerAndLogin();
    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(a.token))
      .send({ granted: true })
      .expect(200);
    await http()
      .put('/api/v1/users/me/body-metrics')
      .set(bearer(a.token))
      .send({ height: 180 })
      .expect(200);

    await http().get('/api/v1/users/me/body-metrics').set(bearer(b.token)).expect(404);
    const profileB = await http().get('/api/v1/users/me').set(bearer(b.token)).expect(200);
    for (const key of BODY_METRIC_KEYS) expect(profileB.body.data).not.toHaveProperty(key);
  });

  it('stores rows in the shape avatar.service reads directly', async () => {
    const { token, email } = await registerAndLogin();
    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(bearer(token))
      .send({ granted: true })
      .expect(200);
    await http()
      .put('/api/v1/users/me/body-metrics')
      .set(bearer(token))
      .send({ height: 171, chest: 95, waist: 78, hips: 99 })
      .expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const row = await prisma.bodyMetrics.findUnique({ where: { userId: user.id } });
    expect(row).toMatchObject({ height: 171, chest: 95, waist: 78, hips: 99, source: 'manual' });
  });
});
