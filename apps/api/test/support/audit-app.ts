import { S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Queue } from 'bullmq';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../../src/infrastructure/storage/storage.service';
import { SocketIoAdapter } from '../../src/modules/notification/realtime/socket-io.adapter';

export interface AuditUser {
  readonly id: string;
  readonly email: string;
  readonly password: string;
  readonly accessToken: string;
  readonly refreshToken: string;
}

export interface AuditApp {
  readonly app: INestApplication;
  readonly prisma: PrismaService;
  /** Set when the app listens (`realtime: true`), for Socket.io clients. */
  readonly baseUrl: string;
  /** supertest agent on the running app. */
  http(): ReturnType<typeof request>;
  /** Registers a fresh account under `domain` (so `cleanup` can find it again). */
  newUser(label?: string): Promise<AuditUser>;
  /** Deletes every account under `domain` and the jobs, queue entries and rows hanging off them. */
  cleanup(): Promise<void>;
  close(): Promise<void>;
}

const QUEUES = ['avatar', 'garment', 'outfit', 'platform'] as const;
const PASSWORD = 'SecureP@ss123';

/**
 * Boots the real AppModule for the audit specs: Postgres and Redis are real, R2 is a stub that
 * answers "nothing there" and nothing leaves the process, and the rate limiter is neutralised
 * (registration alone is limited to 5/min, far below what a sweep across routes needs). Every
 * account is created under `domain`, and `cleanup()` removes them all.
 */
export interface AuditAppOptions {
  /** Listen on an ephemeral port with the Socket.io adapter main.ts installs. */
  readonly realtime?: boolean;
  /** Extra provider overrides (a push transport, a clock...). */
  readonly configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

export async function createAuditApp(
  domain: string,
  options: AuditAppOptions = {},
): Promise<AuditApp> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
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
    });
  const moduleRef = await (options.configure?.(builder) ?? builder).compile();
  const app = moduleRef.createNestApplication({ rawBody: true });
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
  let baseUrl = '';
  if (options.realtime) {
    app.useWebSocketAdapter(new SocketIoAdapter(app));
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  } else {
    await app.init();
  }
  const prisma = moduleRef.get(PrismaService);
  let seq = 0;
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  return {
    app,
    prisma,
    baseUrl,
    http,
    async newUser(label = 'u'): Promise<AuditUser> {
      const email = `${label}${Date.now()}-${++seq}${domain}`;
      const res = await http()
        .post('/api/v1/auth/register')
        .send({ email, password: PASSWORD, firstName: 'Audit', lastName: 'User' })
        .expect(201);
      const { id } = await prisma.user.findUniqueOrThrow({
        where: { email },
        select: { id: true },
      });
      return {
        id,
        email,
        password: PASSWORD,
        accessToken: res.body.data.accessToken as string,
        refreshToken: res.body.data.refreshToken as string,
      };
    },
    async cleanup(): Promise<void> {
      const users = await prisma.user.findMany({
        where: { email: { contains: domain } },
        select: { id: true },
      });
      const ids = users.map((u) => u.id);
      if (ids.length > 0) {
        const jobs = await prisma.processingJob.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        if (jobs.length > 0) {
          const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
          for (const name of QUEUES) {
            const queue = new Queue(name, {
              prefix: process.env.QUEUE_PREFIX,
              connection: { host: url.hostname, port: Number(url.port) || 6379 },
            });
            await Promise.all(
              jobs.map(async (j) => (await queue.getJob(j.id))?.remove().catch(() => undefined)),
            );
            await queue.close();
          }
          await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
        }
      }
      await prisma.user.deleteMany({ where: { email: { contains: domain } } });
    },
    async close(): Promise<void> {
      await app.close();
    },
  };
}

export const bearer = (u: { accessToken: string }): { Authorization: string } => ({
  Authorization: `Bearer ${u.accessToken}`,
});
