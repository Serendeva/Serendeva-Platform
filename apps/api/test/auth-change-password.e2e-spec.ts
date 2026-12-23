import type { INestApplication } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';

const DOMAIN = '@e2e-pwchange.test';
const OLD_PASSWORD = 'SecureP@ss123';
const NEW_PASSWORD = 'BrandNewP@ss1';

const spyEmail = {
  sendVerificationEmail: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
  sendPasswordChangedEmail: vi.fn(async (_to: string): Promise<void> => undefined),
  sendAccountSuspendedEmail: vi.fn(async () => undefined),
  sendAccountRestoredEmail: vi.fn(async () => undefined),
} satisfies EmailService;

async function bootApp(options: { throttle: boolean }): Promise<{
  app: INestApplication;
  prisma: PrismaService;
}> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_SERVICE)
    .useValue(spyEmail);
  // The 5-per-hour limit would 429 this suite's own requests from one loopback client, so the
  // throttle test below boots a second app that keeps the real (in-memory) one.
  if (!options.throttle) {
    builder.overrideProvider(ThrottlerStorage).useValue({
      increment: async () => ({
        totalHits: 1,
        timeToExpire: 60,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] });
  await app.init();
  return { app, prisma: moduleRef.get(PrismaService) };
}

async function cleanUp(prisma: PrismaService): Promise<void> {
  const where = { user: { email: { contains: DOMAIN } } };
  await prisma.refreshToken.deleteMany({ where });
  await prisma.authEvent.deleteMany({ where });
  await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('POST /auth/change-password (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seq = 0;

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (token: string): { Authorization: string } => ({
    Authorization: `Bearer ${token}`,
  });
  const change = (token: string, body: Record<string, unknown>): request.Test =>
    http().post('/api/v1/auth/change-password').set(bearer(token)).send(body);

  async function registerUser(): Promise<{
    token: string;
    refreshToken: string;
    email: string;
    id: string;
  }> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: OLD_PASSWORD, firstName: 'A', lastName: 'B' })
      .expect(201);
    return {
      token: res.body.data.accessToken as string,
      refreshToken: res.body.data.refreshToken as string,
      email,
      id: res.body.data.user.id as string,
    };
  }

  beforeAll(async () => {
    ({ app, prisma } = await bootApp({ throttle: false }));
  });

  afterAll(async () => {
    await cleanUp(prisma);
    await app?.close();
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await cleanUp(prisma);
  });

  it('rejects an unauthenticated call', async () => {
    await http()
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      .expect(401);
  });

  it('rejects a new password that breaks the registration rules, and ends no session', async () => {
    const { token, refreshToken } = await registerUser();
    const res = await change(token, {
      currentPassword: OLD_PASSWORD,
      newPassword: 'short',
    }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
  });

  it('rejects a body with unknown keys or a missing current password', async () => {
    const { token } = await registerUser();
    await change(token, { newPassword: NEW_PASSWORD }).expect(400);
    await change(token, {
      currentPassword: OLD_PASSWORD,
      newPassword: NEW_PASSWORD,
      email: 'someone-else@example.com',
    }).expect(400);
  });

  it('rejects a new password equal to the current one with 400 PASSWORD_UNCHANGED, and ends no session', async () => {
    const { token, refreshToken, email } = await registerUser();
    const res = await change(token, {
      currentPassword: OLD_PASSWORD,
      newPassword: OLD_PASSWORD,
    }).expect(400);
    expect(res.body.error.code).toBe('PASSWORD_UNCHANGED');
    await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
    await http().post('/api/v1/auth/login').send({ email, password: OLD_PASSWORD }).expect(200);
    expect(spyEmail.sendPasswordChangedEmail).not.toHaveBeenCalled();
  });

  it('refuses a wrong current password with 403 REAUTH_FAILED (not 401) and changes nothing', async () => {
    const { token, refreshToken, email } = await registerUser();
    const res = await change(token, {
      currentPassword: 'not-the-password',
      newPassword: NEW_PASSWORD,
    }).expect(403);
    expect(res.body.error.code).toBe('REAUTH_FAILED');

    await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
    await http().post('/api/v1/auth/login').send({ email, password: OLD_PASSWORD }).expect(200);
    await http().post('/api/v1/auth/login').send({ email, password: NEW_PASSWORD }).expect(401);
    expect(spyEmail.sendPasswordChangedEmail).not.toHaveBeenCalled();
  });

  it('counts wrong current passwords toward the login backoff, in both directions', async () => {
    const { token, email } = await registerUser();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await change(token, { currentPassword: 'wrong-guess-1', newPassword: NEW_PASSWORD }).expect(
        403,
      );
    }

    // The counter is shared: the right password is now made to wait, here...
    const waiting = await change(token, {
      currentPassword: OLD_PASSWORD,
      newPassword: NEW_PASSWORD,
    }).expect(429);
    expect(waiting.body.error.code).toBe('REAUTH_RATE_LIMITED');
    // ...and at login, which is what stops a stolen access token from guessing the password.
    await http().post('/api/v1/auth/login').send({ email, password: OLD_PASSWORD }).expect(401);
  });

  it('refuses a Google-only account (no password) the same way as a wrong password', async () => {
    const { token, email } = await registerUser();
    await prisma.user.update({ where: { email }, data: { passwordHash: null } });

    const res = await change(token, {
      currentPassword: OLD_PASSWORD,
      newPassword: NEW_PASSWORD,
    }).expect(403);
    expect(res.body.error.code).toBe('REAUTH_FAILED');
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).passwordHash).toBeNull();
  });

  describe('on success', () => {
    it('swaps the password: the new one logs in and the old one no longer does', async () => {
      const { token, email } = await registerUser();
      await change(token, { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }).expect(200);

      await http().post('/api/v1/auth/login').send({ email, password: NEW_PASSWORD }).expect(200);
      await http().post('/api/v1/auth/login').send({ email, password: OLD_PASSWORD }).expect(401);
    });

    it('returns a fresh session in the shape login returns, without any password material', async () => {
      const { token, refreshToken, email, id } = await registerUser();
      const res = await change(token, {
        currentPassword: OLD_PASSWORD,
        newPassword: NEW_PASSWORD,
      }).expect(200);

      expect(res.body.data).toMatchObject({
        user: { id, email, firstName: 'A', lastName: 'B', role: 'CONSUMER', isVerified: false },
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });
      expect(res.body.data.refreshToken).not.toBe(refreshToken);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2|currentPassword/);

      // The web client keeps its refresh token in this cookie: it must carry the new one.
      const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      expect(cookies.some((c) => c.startsWith(`serendeva_rt=${res.body.data.refreshToken}`))).toBe(
        true,
      );
    });

    it('ends the old sessions (every device) but the new refresh token and access token work', async () => {
      const { token, refreshToken, email } = await registerUser();
      const otherDevice = await http()
        .post('/api/v1/auth/login')
        .send({ email, password: OLD_PASSWORD })
        .expect(200);
      const res = await change(token, {
        currentPassword: OLD_PASSWORD,
        newPassword: NEW_PASSWORD,
      }).expect(200);

      await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: otherDevice.body.data.refreshToken as string })
        .expect(401);

      // The access tokens already issued stay valid until they expire (15 minutes; SECURITY.md 5.4b),
      // so only the fresh pair is asserted to work, not that the old access token is dead.
      await http()
        .get('/api/v1/users/me')
        .set(bearer(res.body.data.accessToken as string))
        .expect(200);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: res.body.data.refreshToken as string })
        .expect(200);
    });

    it('records a PASSWORD_CHANGE audit row and sends the notice with no link or secret in it', async () => {
      const { token, email, id } = await registerUser();
      await change(token, { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
        .set('User-Agent', 'e2e-agent')
        .expect(200);

      const rows = await prisma.authEvent.findMany({
        where: { userId: id, type: 'PASSWORD_CHANGE' },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userAgent: 'e2e-agent', consumedAt: null });
      expect(rows[0]?.ip).toEqual(expect.any(String));

      expect(spyEmail.sendPasswordChangedEmail).toHaveBeenCalledTimes(1);
      expect(spyEmail.sendPasswordChangedEmail.mock.calls[0]).toEqual([email]);
    });

    it('still succeeds when the notice email cannot be sent', async () => {
      const { token, email } = await registerUser();
      spyEmail.sendPasswordChangedEmail.mockRejectedValueOnce(new Error('mail provider down'));

      await change(token, { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
      await http().post('/api/v1/auth/login').send({ email, password: NEW_PASSWORD }).expect(200);
    });
  });
});

describe('POST /auth/change-password rate limit (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await bootApp({ throttle: true }));
  });

  afterAll(async () => {
    await cleanUp(prisma);
    await app?.close();
  });

  it('allows 5 calls an hour per client, then answers 429', async () => {
    const email = `throttle-${Date.now()}${DOMAIN}`;
    const registered = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: OLD_PASSWORD, firstName: 'A', lastName: 'B' })
      .expect(201);
    const token = registered.body.data.accessToken as string;

    // An invalid body is refused cheaply (no hashing) but still counts against the limit.
    const send = (): request.Test =>
      request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set({ Authorization: `Bearer ${token}` })
        .send({ currentPassword: OLD_PASSWORD, newPassword: 'short' });
    for (let call = 0; call < 5; call += 1) await send().expect(400);
    await send().expect(429);
  });
});
