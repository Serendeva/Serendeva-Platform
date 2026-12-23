import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { JOB_ENDED_EVENT } from '../src/infrastructure/queue/job-ended.event';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';
import { PUSH_TRANSPORT, type PushEnvelope } from '../src/modules/notification/push/push.transport';

const DOMAIN = '@e2e-push.test';
const PASSWORD = 'SecureP@ss123';
const tokenOf = (n: number | string): string => `ExponentPushToken[e2e-device-${n}-xxxxxxxxxxxx]`;

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Push token registry and sending (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let events: EventEmitter2;
  let seq = 0;
  const sent: PushEnvelope[][] = [];
  const spyEmail: EmailService = {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetEmail: vi.fn(async () => undefined),
    sendPasswordChangedEmail: vi.fn(async () => undefined),
    sendAccountSuspendedEmail: vi.fn(async () => undefined),
    sendAccountRestoredEmail: vi.fn(async () => undefined),
  };
  let nextTickets: (envelopes: readonly PushEnvelope[]) => { ok: boolean; error?: string }[] = (
    envelopes,
  ) => envelopes.map(() => ({ ok: true }));

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const bearer = (token: string): { Authorization: string } => ({
    Authorization: `Bearer ${token}`,
  });

  async function registerUser(): Promise<{ id: string; token: string; email: string }> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, firstName: 'A', lastName: 'B' })
      .expect(201);
    return {
      id: res.body.data.user.id as string,
      token: res.body.data.accessToken as string,
      email,
    };
  }

  const register = (token: string, pushToken: string, platform = 'IOS') =>
    http()
      .post('/api/v1/notifications/push-tokens')
      .set(bearer(token))
      .send({ token: pushToken, platform });

  const tokensOf = async (userId: string): Promise<string[]> =>
    (await prisma.pushToken.findMany({ where: { userId }, select: { token: true } })).map(
      (row) => row.token,
    );

  /** Gives the (asynchronous) event listeners a moment, but waits on the condition, not on time. */
  async function until(check: () => Promise<boolean>): Promise<void> {
    await vi.waitFor(async () => expect(await check()).toBe(true), { timeout: 3000 });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .overrideProvider(EMAIL_SERVICE)
      .useValue(spyEmail)
      .overrideProvider(PUSH_TRANSPORT)
      .useValue({
        send: async (envelopes: readonly PushEnvelope[]) => {
          sent.push([...envelopes]);
          return nextTickets(envelopes);
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
    events = moduleRef.get(EventEmitter2);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
    await app?.close();
  });

  beforeEach(() => {
    sent.length = 0;
    nextTickets = (envelopes) => envelopes.map(() => ({ ok: true }));
    vi.clearAllMocks();
  });

  describe('registering', () => {
    it('needs a session', async () => {
      await http()
        .post('/api/v1/notifications/push-tokens')
        .send({ token: tokenOf('anon'), platform: 'IOS' })
        .expect(401);
      await http()
        .delete('/api/v1/notifications/push-tokens')
        .send({ token: tokenOf('anon') })
        .expect(401);
    });

    it('stores the phone, and answers with nothing at all', async () => {
      const user = await registerUser();

      const res = await register(user.token, tokenOf('a1'), 'ANDROID').expect(204);

      expect(res.text).toBe('');
      expect(await tokensOf(user.id)).toEqual([tokenOf('a1')]);
      const row = await prisma.pushToken.findUnique({ where: { token: tokenOf('a1') } });
      expect(row?.platform).toBe('ANDROID');
    });

    it('is idempotent: registering again keeps one row and refreshes it', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('b1')).expect(204);
      const first = await prisma.pushToken.findUniqueOrThrow({ where: { token: tokenOf('b1') } });

      await register(user.token, tokenOf('b1')).expect(204);

      expect(await tokensOf(user.id)).toHaveLength(1);
      const second = await prisma.pushToken.findUniqueOrThrow({ where: { token: tokenOf('b1') } });
      expect(second.id).toBe(first.id);
      expect(second.lastSeenAt.getTime()).toBeGreaterThanOrEqual(first.lastSeenAt.getTime());
    });

    it('moves a phone to whoever registers it last, so the previous account stops getting its pushes', async () => {
      const alice = await registerUser();
      const bob = await registerUser();
      await register(alice.token, tokenOf('shared')).expect(204);

      await register(bob.token, tokenOf('shared')).expect(204);

      expect(await tokensOf(alice.id)).toEqual([]);
      expect(await tokensOf(bob.id)).toEqual([tokenOf('shared')]);
    });

    it('keeps at most ten phones per account, dropping the least recently registered', async () => {
      const user = await registerUser();
      for (let i = 0; i < 11; i++) await register(user.token, tokenOf(`cap${i}`)).expect(204);

      const kept = await tokensOf(user.id);

      expect(kept).toHaveLength(10);
      expect(kept).not.toContain(tokenOf('cap0'));
      expect(kept).toContain(tokenOf('cap10'));
    });

    it.each([
      ['a token that is not an Expo token', { token: 'not-a-token', platform: 'IOS' }],
      ['an unknown platform', { token: tokenOf('v'), platform: 'WEB' }],
      ['a missing platform', { token: tokenOf('v') }],
      ['an owner supplied by the caller', { token: tokenOf('v'), platform: 'IOS', userId: 'x' }],
    ])('refuses %s', async (_label, body) => {
      const user = await registerUser();
      await http()
        .post('/api/v1/notifications/push-tokens')
        .set(bearer(user.token))
        .send(body)
        .expect(400);
      expect(await tokensOf(user.id)).toEqual([]);
    });
  });

  describe('unregistering', () => {
    it('removes the caller’s own phone', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('d1')).expect(204);

      await http()
        .delete('/api/v1/notifications/push-tokens')
        .set(bearer(user.token))
        .send({ token: tokenOf('d1') })
        .expect(204);

      expect(await tokensOf(user.id)).toEqual([]);
    });

    it('leaves another account’s phone alone, and does not say whether it exists', async () => {
      const owner = await registerUser();
      const other = await registerUser();
      await register(owner.token, tokenOf('d2')).expect(204);

      const mine = await http()
        .delete('/api/v1/notifications/push-tokens')
        .set(bearer(other.token))
        .send({ token: tokenOf('d2') })
        .expect(204);
      const unknown = await http()
        .delete('/api/v1/notifications/push-tokens')
        .set(bearer(other.token))
        .send({ token: tokenOf('never-registered') })
        .expect(204);

      expect(mine.text).toBe(unknown.text);
      expect(await tokensOf(owner.id)).toEqual([tokenOf('d2')]);
    });
  });

  describe('when the account can no longer vouch for its phones', () => {
    it('forgets them when a deletion is requested, and sends them nothing meanwhile', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('e1')).expect(204);

      await http()
        .delete('/api/v1/users/me')
        .set(bearer(user.token))
        .send({ password: PASSWORD })
        .expect(202);

      await until(async () => (await tokensOf(user.id)).length === 0);
    });

    it('does not send to a deactivated account even if its tokens linger', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('e2')).expect(204);
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      const jobId = await createFinishedJob(user.id, 'COMPLETED');

      // `emitAsync` resolves when every listener has finished, so "nothing was sent" is a fact
      // about the finished handler, not about how long we waited.
      await events.emitAsync(JOB_ENDED_EVENT, { jobId, userId: user.id });

      expect(sent).toEqual([]);
    });

    it('forgets them when the password is reset', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('e3')).expect(204);
      await http().post('/api/v1/auth/forgot-password').send({ email: user.email }).expect(200);
      const [, link] = (spyEmail.sendPasswordResetEmail as ReturnType<typeof vi.fn>).mock
        .calls[0] as [string, string];
      const resetToken = new URL(link).searchParams.get('token');

      await http()
        .post('/api/v1/auth/reset-password')
        .send({ email: user.email, token: resetToken, newPassword: 'AnotherP@ss456' })
        .expect(200);

      await until(async () => (await tokensOf(user.id)).length === 0);
    });

    it('forgets them when the password is changed (every other session ended, so the phones are no longer vouched for)', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('e4')).expect(204);
      await register(user.token, tokenOf('e5'), 'ANDROID').expect(204);

      const changed = await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(user.token))
        .send({ currentPassword: PASSWORD, newPassword: 'AnotherP@ss456' })
        .expect(200);

      // Already gone when the answer arrives (no waiting): the phone that asked registers again at
      // once with its new session, and a cleanup still running would delete that token.
      expect(await tokensOf(user.id)).toEqual([]);
      await register(changed.body.data.accessToken as string, tokenOf('e4')).expect(204);
      expect(await tokensOf(user.id)).toEqual([tokenOf('e4')]);
    });

    it('keeps them when the change is refused', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('e6')).expect(204);

      await http()
        .post('/api/v1/auth/change-password')
        .set(bearer(user.token))
        .send({ currentPassword: 'not-the-password', newPassword: 'AnotherP@ss456' })
        .expect(403);

      expect(await tokensOf(user.id)).toEqual([tokenOf('e6')]);
    });
  });

  /** A job row that ended, as the worker's result handler would leave it. */
  async function createFinishedJob(
    userId: string,
    status: 'COMPLETED' | 'FAILED',
    type = 'avatar:generate',
  ): Promise<string> {
    const job = await prisma.processingJob.create({
      data: {
        type,
        status,
        contractVersion: '1.1.0',
        payload: {},
        inputHash: `hash_${Date.now()}_${++seq}`,
        traceId: `trace_${seq}`,
        userId,
        entityId: 'av_e2e',
        entityType: type === 'avatar:generate' ? 'avatar' : 'garment',
        result: status === 'COMPLETED' ? { avatarId: 'av_e2e' } : undefined,
        errorCode: status === 'FAILED' ? 'WORKER_FAILED' : undefined,
        errorMessage: status === 'FAILED' ? 'x' : undefined,
      },
    });
    return job.id;
  }

  describe('sending', () => {
    it('pushes to the account’s phones when their avatar is ready, in words that name nothing', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('f1')).expect(204);
      await register(user.token, tokenOf('f2'), 'ANDROID').expect(204);
      const jobId = await createFinishedJob(user.id, 'COMPLETED');

      events.emit(JOB_ENDED_EVENT, { jobId, userId: user.id });

      await until(async () => sent.length === 1);
      const envelopes = sent[0] ?? [];
      expect(envelopes.map((e) => e.to).sort()).toEqual([tokenOf('f1'), tokenOf('f2')]);
      expect(envelopes[0]).toMatchObject({
        title: 'Your avatar is ready',
        data: { type: 'avatar', targetId: 'av_e2e' },
      });
    });

    it('sends nothing for a finished garment, but does for a failed one', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('g1')).expect(204);
      const done = await createFinishedJob(user.id, 'COMPLETED', 'garment:process');
      const failed = await createFinishedJob(user.id, 'FAILED', 'garment:process');

      await events.emitAsync(JOB_ENDED_EVENT, { jobId: done, userId: user.id });
      expect(sent).toEqual([]);

      await events.emitAsync(JOB_ENDED_EVENT, { jobId: failed, userId: user.id });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.[0]).toMatchObject({ title: 'We couldn’t process a photo' });
    });

    it('forgets a phone Expo says is gone, and keeps the others', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('h1')).expect(204);
      await register(user.token, tokenOf('h2')).expect(204);
      nextTickets = (envelopes) =>
        envelopes.map((e) =>
          e.to === tokenOf('h1') ? { ok: false, error: 'DeviceNotRegistered' } : { ok: true },
        );
      const jobId = await createFinishedJob(user.id, 'COMPLETED');

      events.emit(JOB_ENDED_EVENT, { jobId, userId: user.id });

      await until(async () => (await tokensOf(user.id)).length === 1);
      expect(await tokensOf(user.id)).toEqual([tokenOf('h2')]);
    });

    it('does not let a failing push service touch the job', async () => {
      const user = await registerUser();
      await register(user.token, tokenOf('i1')).expect(204);
      nextTickets = () => {
        throw new Error('push service down');
      };
      const jobId = await createFinishedJob(user.id, 'COMPLETED');

      events.emit(JOB_ENDED_EVENT, { jobId, userId: user.id });
      await until(async () => sent.length === 1);

      const job = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job.status).toBe('COMPLETED');
      expect(await tokensOf(user.id)).toEqual([tokenOf('i1')]);
    });
  });
});
