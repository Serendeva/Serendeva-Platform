import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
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
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: '@e2e-auth.test' } } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-auth.test' } } });
  });

  it('registers, sets a refresh cookie, and returns a token pair', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'new@e2e-auth.test',
        password: 'SecureP@ss123',
        firstName: 'Dimath',
        lastName: 'J',
      })
      .expect(201);

    expect(res.body.data.user.email).toBe('new@e2e-auth.test');
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.headers['set-cookie']?.[0]).toMatch(/serendeva_rt=/);
  });

  it('rejects a duplicate registration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'dup@e2e-auth.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'dup@e2e-auth.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(409);

    expect(res.body.success).toBe(false);
  });

  it('logs in and can refresh using the returned refresh token in the body (mobile flow)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'flow@e2e-auth.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'flow@e2e-auth.test', password: 'SecureP@ss123' })
      .expect(200);

    const refreshToken = login.body.data.refreshToken as string;

    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(refreshed.body.data.refreshToken).not.toBe(refreshToken);

    // The old refresh token must now be dead (rotation).
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('rejects an invalid request body (Zod validation runs end-to-end)', async () => {
    // Uses /auth/login (not /auth/register) so this doesn't share the register
    // endpoint's separately-throttled 5/min bucket with the other tests in this file.
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('rejects login with wrong password', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'wrongpw@e2e-auth.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'wrongpw@e2e-auth.test', password: 'nope-nope-nope' })
      .expect(401);
  });

  it('rejects an invalid Google ID token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ idToken: 'not-a-real-google-id-token-xxxxxxxxxxxxxxxxxxxx' })
      .expect(401);

    expect(res.body.success).toBe(false);
  });
});
