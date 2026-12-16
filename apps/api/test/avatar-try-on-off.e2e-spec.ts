import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';

const DOMAIN = '@e2e-tryon-off.test';

// The other suites run with the feature on (vitest.config.ts). This one starts the app the way it
// ships: TRY_ON_ENABLED not set to `true`, because no worker renders try-on pictures yet.
describe('POST /avatar/try-on with try-on switched off (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const previous = process.env.TRY_ON_ENABLED;

  beforeAll(async () => {
    process.env.TRY_ON_ENABLED = 'false';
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
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    if (previous === undefined) delete process.env.TRY_ON_ENABLED;
    else process.env.TRY_ON_ENABLED = previous;
    if (prisma) {
      const users = await prisma.user.findMany({
        where: { email: { contains: DOMAIN } },
        select: { id: true },
      });
      await prisma.processingJob.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
      await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
    }
    await app?.close();
  });

  it('answers 503 TRY_ON_UNAVAILABLE and creates no job for a signed-in user with a ready avatar', async () => {
    const email = `u${Date.now()}${DOMAIN}`;
    const register = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const token = register.body.data.accessToken as string;
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await prisma.avatar.create({
      data: {
        userId: user.id,
        status: 'READY',
        meshKey: `users/${user.id}/avatar/model.glb`,
        processedAt: new Date('2026-10-01T10:00:00.000Z'),
      },
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/avatar/try-on')
      .set('Authorization', `Bearer ${token}`)
      .send({ outfitId: 'out_anything' })
      .expect(503);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('TRY_ON_UNAVAILABLE');
    expect(res.body.error.message).toBe('Try-on pictures are not available yet.');
    expect(await prisma.processingJob.count({ where: { userId: user.id } })).toBe(0);
  });
});
