import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';

const EMAIL = 'audit@e2e-auth-events.test';
const USER_AGENT = 'e2e-audit-agent/1.0';

// Requires local Postgres + Redis (docker compose up -d postgres redis). An app of its own, so its
// sign-up and reset requests do not count against another file's per-route throttle.
describe('Account security events record who asked (e2e, #309)', () => {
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
    await prisma.user.deleteMany({ where: { email: EMAIL } });
  });

  async function eventsOf(email: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    return prisma.authEvent.findMany({
      where: { userId: user.id },
      select: { type: true, ip: true, userAgent: true },
    });
  }

  const fromTheCaller = {
    ip: expect.stringContaining('127.0.0.1'),
    userAgent: USER_AGENT,
  };

  it('records the IP address and user agent of a sign-up', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('User-Agent', USER_AGENT)
      .send({ email: EMAIL, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);

    expect(await eventsOf(EMAIL)).toEqual([{ type: 'EMAIL_VERIFICATION', ...fromTheCaller }]);
  });

  it('records the IP address and user agent of a password-reset request', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: EMAIL, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .set('User-Agent', USER_AGENT)
      .send({ email: EMAIL })
      .expect(200);

    const reset = (await eventsOf(EMAIL)).filter((event) => event.type === 'PASSWORD_RESET');
    expect(reset).toEqual([{ type: 'PASSWORD_RESET', ...fromTheCaller }]);
  });
});
