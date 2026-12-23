import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';

function extractToken(link: string): string {
  const token = new URL(link).searchParams.get('token');
  if (!token) throw new Error('test setup failed: captured link has no token param');
  return token;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Auth verification + password reset (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const spyEmail: EmailService = {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetEmail: vi.fn(async () => undefined),
    sendPasswordChangedEmail: vi.fn(async () => undefined),
    sendAccountSuspendedEmail: vi.fn(async () => undefined),
    sendAccountRestoredEmail: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_SERVICE)
      .useValue(spyEmail)
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: '@e2e-verify.test' } } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-verify.test' } } });
  });

  it('registers (sending a verification email), then confirms it via /auth/verify-email', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'verify@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    expect(spyEmail.sendVerificationEmail).toHaveBeenCalledTimes(1);
    const [to, link] = (spyEmail.sendVerificationEmail as ReturnType<typeof vi.fn>).mock
      .calls[0] as [string, string];
    expect(to).toBe('verify@e2e-verify.test');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ email: 'verify@e2e-verify.test', token: extractToken(link) })
      .expect(200);

    const user = await prisma.user.findUnique({ where: { email: 'verify@e2e-verify.test' } });
    expect(user?.isVerified).toBe(true);
  });

  it('rejects an invalid verify-email token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'badtoken@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({
        email: 'badtoken@e2e-verify.test',
        token: 'not-the-real-token-xxxxxxxxxxxxxxxxxxxxxxxx',
      })
      .expect(401);
  });

  it('resends the verification email for the authenticated caller', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'resend@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);
    const accessToken = registerRes.body.data.accessToken as string;

    await request(app.getHttpServer())
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // Once from register, once from the explicit resend.
    expect(spyEmail.sendVerificationEmail).toHaveBeenCalledTimes(2);
  });

  it('always responds 200 for forgot-password whether or not the account exists', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@e2e-verify.test' })
      .expect(200);
    expect(spyEmail.sendPasswordResetEmail).not.toHaveBeenCalled();

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'reset@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'reset@e2e-verify.test' })
      .expect(200);
    expect(spyEmail.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it('resets the password via /auth/reset-password, revoking existing sessions and allowing login with the new password', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'fullreset@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);
    const oldRefreshToken = registerRes.body.data.refreshToken as string;

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'fullreset@e2e-verify.test' })
      .expect(200);

    const [, link] = (spyEmail.sendPasswordResetEmail as ReturnType<typeof vi.fn>).mock
      .calls[0] as [string, string];

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        email: 'fullreset@e2e-verify.test',
        token: extractToken(link),
        newPassword: 'BrandNewP@ss1',
      })
      .expect(200);

    // Old session must be dead (revokeAllForUser ran).
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefreshToken })
      .expect(401);

    // New password works.
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'fullreset@e2e-verify.test', password: 'BrandNewP@ss1' })
      .expect(200);

    // Old password no longer works.
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'fullreset@e2e-verify.test', password: 'SecureP@ss123' })
      .expect(401);
  });
});
