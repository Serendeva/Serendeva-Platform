import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { AccountSuspensionService } from '../src/modules/admin/account-suspension.service';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';
import { PasswordService } from '../src/modules/auth/services/password.service';
import { TokenService } from '../src/modules/auth/services/token.service';

const DOMAIN = '@e2e-suspension.test';
const PASSWORD = 'SecureP@ss123';
/** Who and why, as the operator command passes them (#315). */
const BY = { reason: 'Broke the fair-use terms', actor: 'e2e-operator' };

interface Harness {
  readonly app: INestApplication;
  readonly prisma: PrismaService;
  readonly suspension: AccountSuspensionService;
  readonly tokens: TokenService;
  readonly passwords: PasswordService;
  readonly email: Record<keyof EmailService, ReturnType<typeof vi.fn>>;
}

/**
 * One app per group: sign-in is throttled per app instance (5 a minute), and one app for every case
 * here would run out. Accounts are made directly (a real password hash and issued tokens) so only the
 * routes under test spend the throttle.
 */
async function boot(): Promise<Harness> {
  const spyEmail: EmailService = {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetEmail: vi.fn(async () => undefined),
    sendPasswordChangedEmail: vi.fn(async () => undefined),
    sendAccountSuspendedEmail: vi.fn(async () => undefined),
    sendAccountRestoredEmail: vi.fn(async () => undefined),
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_SERVICE)
    .useValue(spyEmail)
    .compile();
  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] });
  await app.init();
  return {
    app,
    prisma: moduleRef.get(PrismaService),
    suspension: moduleRef.get(AccountSuspensionService),
    tokens: moduleRef.get(TokenService),
    passwords: moduleRef.get(PasswordService),
    email: spyEmail as unknown as Harness['email'],
  };
}

async function createAccount(
  h: Harness,
  email: string,
): Promise<{ userId: string; accessToken: string; refreshToken: string }> {
  const user = await h.prisma.user.create({
    data: {
      email,
      passwordHash: await h.passwords.hash(PASSWORD),
      firstName: 'A',
      lastName: 'B',
      isVerified: true,
    },
  });
  const pair = await h.tokens.issueTokenPair({ id: user.id, role: 'CONSUMER' });
  return { userId: user.id, ...pair };
}

function login(h: Harness, email: string) {
  return request(h.app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: PASSWORD });
}

function refresh(h: Harness, refreshToken: string) {
  return request(h.app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken });
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Account suspension: sessions (e2e, #310)', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await boot();
  });

  afterAll(async () => {
    await h?.app.close();
  });

  beforeEach(async () => {
    await h.prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  it('ends every session and refuses sign-in until the suspension is lifted', async () => {
    const email = `suspended${DOMAIN}`;
    const { accessToken, refreshToken } = await createAccount(h, email);

    await h.suspension.suspend(email, BY);

    await request(h.app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    await refresh(h, refreshToken).expect(401);
    const refused = await login(h, email).expect(403);
    expect(refused.body.error.code).toBe('ACCOUNT_SUSPENDED');

    await h.suspension.lift(email, BY);

    await login(h, email).expect(200);
  });

  it('revokes every refresh token and forgets every phone when it suspends', async () => {
    const email = `revoked${DOMAIN}`;
    const { userId, accessToken } = await createAccount(h, email);
    await request(h.app.getHttpServer())
      .post('/api/v1/notifications/push-tokens')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ token: 'ExponentPushToken[suspension-e2e]', platform: 'ANDROID' })
      .expect(204);

    await h.suspension.suspend(email, BY);

    expect(await h.prisma.refreshToken.count({ where: { userId, revokedAt: null } })).toBe(0);
    expect(await h.prisma.pushToken.count({ where: { userId } })).toBe(0);
  });

  it('does not bring back a session when the suspension is lifted', async () => {
    const email = `lifted${DOMAIN}`;
    const { userId, refreshToken } = await createAccount(h, email);
    await h.suspension.suspend(email, BY);
    // Tokens issued while the suspension was committing (a refresh or a sign-in racing it).
    const racedA = await h.tokens.issueTokenPair({ id: userId, role: 'CONSUMER' });
    const racedB = await h.tokens.issueTokenPair({ id: userId, role: 'CONSUMER' });

    // Still suspended: the account check refuses it even though the row was never revoked.
    await refresh(h, racedA.refreshToken).expect(401);

    await h.suspension.lift(email, BY);

    await refresh(h, refreshToken).expect(401);
    await refresh(h, racedB.refreshToken).expect(401);
    await login(h, email).expect(200);
  });

  it('answers a wrong password on a suspended account like any wrong password', async () => {
    const email = `wrong-password${DOMAIN}`;
    await createAccount(h, email);
    await h.suspension.suspend(email, BY);

    const res = await request(h.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'NotTheP@ss123' })
      .expect(401);

    expect(res.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(JSON.stringify(res.body).toLowerCase()).not.toContain('suspend');
  });

  it('keeps the first date on a repeat suspension, ends sessions issued since, and repairs a hand edit', async () => {
    const email = `twice${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    const first = await h.suspension.suspend(email, BY);
    const { suspendedAt } = await h.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const between = await h.tokens.issueTokenPair({ id: userId, role: 'CONSUMER' });
    // Someone flips the account back on by hand, leaving suspendedAt set.
    await h.prisma.user.update({ where: { id: userId }, data: { isActive: true } });

    const second = await h.suspension.suspend(email, BY);

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.suspendedAt).toEqual(suspendedAt);
    expect(user.isActive).toBe(false);
    await refresh(h, between.refreshToken).expect(401);
  });

  it('changes nothing, and ends no session, when lifting an account that is not switched off', async () => {
    const email = `active-lift${DOMAIN}`;
    const { refreshToken } = await createAccount(h, email);

    const outcome = await h.suspension.lift(email, BY);

    expect(outcome).toMatchObject({ changed: false, deletionPending: false });
    await refresh(h, refreshToken).expect(200);
  });

  it('records who suspended and lifted the account, when and why (#315)', async () => {
    const email = `audited${DOMAIN}`;
    const { userId } = await createAccount(h, email);

    await h.suspension.suspend(email, BY);
    await h.suspension.suspend(email, { reason: 'Kept on uploading', actor: 'second-operator' });
    await h.suspension.lift(email, { reason: 'Appeal accepted', actor: 'e2e-operator' });
    await h.suspension.lift(email, { reason: 'Nothing to lift', actor: 'e2e-operator' });

    const events = await h.prisma.operatorEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { action: true, reason: true, actor: true },
    });
    // The second lift changed nothing, so it leaves no record.
    expect(events).toEqual([
      { action: 'SUSPENDED', reason: BY.reason, actor: BY.actor },
      { action: 'SUSPENDED', reason: 'Kept on uploading', actor: 'second-operator' },
      { action: 'LIFTED', reason: 'Appeal accepted', actor: 'e2e-operator' },
    ]);
  });

  it('emails the reason when it suspends, and says so when the account is back on (#315)', async () => {
    const email = `noticed${DOMAIN}`;
    await createAccount(h, email);
    h.email.sendAccountSuspendedEmail.mockClear();
    h.email.sendAccountRestoredEmail.mockClear();

    const suspended = await h.suspension.suspend(email, BY);
    const lifted = await h.suspension.lift(email, BY);

    expect(h.email.sendAccountSuspendedEmail).toHaveBeenCalledWith(email, {
      reason: BY.reason,
      contact: null,
      erasureDate: expect.any(Date),
      deletionPending: false,
    });
    expect(h.email.sendAccountRestoredEmail).toHaveBeenCalledWith(email, { wasSuspended: true });
    expect(suspended.notice).toBe('sent');
    expect(lifted.notice).toBe('sent');
  });

  it('keeps the suspension when the notice email fails, and says the email was not sent', async () => {
    const email = `notice-failed${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    h.email.sendAccountSuspendedEmail.mockRejectedValueOnce(new Error('provider down'));

    const outcome = await h.suspension.suspend(email, BY);

    expect(outcome.notice).toBe('failed');
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.suspendedAt).not.toBeNull();
    await login(h, email).expect(403);
  });

  it('tells the owner the real erasure date: 365 days after the first suspension, even on a repeat', async () => {
    const email = `dated${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    await h.suspension.suspend(email, BY);
    const firstAt = new Date(Date.now() - 300 * 86_400_000);
    await h.prisma.user.update({ where: { id: userId }, data: { suspendedAt: firstAt } });
    h.email.sendAccountSuspendedEmail.mockClear();

    await h.suspension.suspend(email, { reason: 'Again', actor: 'e2e-operator' });

    const notice = h.email.sendAccountSuspendedEmail.mock.calls[0]?.[1] as { erasureDate: Date };
    expect(notice.erasureDate.getTime()).toBe(firstAt.getTime() + 365 * 86_400_000);
  });

  it('tells the owner their pending deletion still runs, with its own earlier date', async () => {
    const email = `dated-leaving${DOMAIN}`;
    await createAccount(h, email);
    const requestedAt = new Date(Date.now() - 10 * 86_400_000);
    await h.prisma.user.update({
      where: { email },
      data: { isActive: false, deletionRequestedAt: requestedAt },
    });
    h.email.sendAccountSuspendedEmail.mockClear();

    await h.suspension.suspend(email, BY);

    const notice = h.email.sendAccountSuspendedEmail.mock.calls[0]?.[1] as {
      erasureDate: Date;
      deletionPending: boolean;
    };
    expect(notice.deletionPending).toBe(true);
    expect(notice.erasureDate.getTime()).toBe(requestedAt.getTime() + 30 * 86_400_000);
  });

  it('refuses to suspend an account the purge has started erasing, and tells no one', async () => {
    const email = `suspend-while-erased${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    await h.prisma.user.update({
      where: { id: userId },
      data: { isActive: false, deletionRequestedAt: new Date(), purgeStartedAt: new Date() },
    });
    h.email.sendAccountSuspendedEmail.mockClear();

    await expect(h.suspension.suspend(email, BY)).rejects.toThrow(/being erased/i);

    expect(h.email.sendAccountSuspendedEmail).not.toHaveBeenCalled();
    expect(await h.prisma.operatorEvent.count({ where: { userId } })).toBe(0);
  });

  it('does not tell someone who was never suspended that a suspension was lifted', async () => {
    const email = `hand-off-notice${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({ where: { email }, data: { isActive: false } });
    h.email.sendAccountRestoredEmail.mockClear();

    await h.suspension.lift(email, BY);

    expect(h.email.sendAccountRestoredEmail).toHaveBeenCalledWith(email, { wasSuspended: false });
  });

  it('requests erasure for someone who cannot sign in, as their own deletion would (#315)', async () => {
    const email = `erase-request${DOMAIN}`;
    const { userId, refreshToken } = await createAccount(h, email);
    await h.suspension.suspend(email, BY);

    const first = await h.suspension.requestErasure(email, {
      reason: 'Asked by email',
      actor: 'ops',
    });
    const { deletionRequestedAt } = await h.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const again = await h.suspension.requestErasure(email, { reason: 'Asked twice', actor: 'ops' });

    expect(first.changed).toBe(true);
    expect(again.changed).toBe(false);
    expect(deletionRequestedAt).not.toBeNull();
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.deletionRequestedAt).toEqual(deletionRequestedAt); // the 30-day clock never restarts
    expect(first.erasureDate.getTime()).toBe(
      (deletionRequestedAt?.getTime() ?? 0) + 30 * 86_400_000,
    );
    await refresh(h, refreshToken).expect(401);
    const actions = await h.prisma.operatorEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { action: true },
    });
    expect(actions.map((row) => row.action)).toEqual([
      'SUSPENDED',
      'ERASURE_REQUESTED',
      'ERASURE_REQUESTED',
    ]);
  });

  it('exports the data of someone who cannot sign in, and records who did it and why (#315)', async () => {
    const email = `export-request${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    await h.suspension.suspend(email, BY);

    const json = await h.suspension.exportData(email, { reason: 'Access request', actor: 'ops' });

    const file = JSON.parse(json) as {
      user: { email: string };
      operatorEvents: { action: string; reason: string }[];
    };
    expect(file.user.email).toBe(email);
    expect(file.operatorEvents.map((row) => row.action)).toEqual(['SUSPENDED', 'EXPORTED']);
    expect(json).not.toContain('e2e-operator');
    expect(json).not.toContain('"ops"');
    expect(await h.prisma.operatorEvent.count({ where: { userId, action: 'EXPORTED' } })).toBe(1);
  });

  it('refuses to lift an account the purge has started erasing (#315)', async () => {
    const email = `being-erased${DOMAIN}`;
    const { userId } = await createAccount(h, email);
    await h.suspension.suspend(email, BY);
    await h.prisma.user.update({ where: { id: userId }, data: { purgeStartedAt: new Date() } });

    await expect(h.suspension.lift(email, BY)).rejects.toThrow(/being erased/i);

    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.suspendedAt).not.toBeNull();
    expect(user.isActive).toBe(false);
  });
});

describe('Account suspension: switched-off accounts and deletion (e2e, #310)', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await boot();
  });

  afterAll(async () => {
    await h?.app.close();
  });

  beforeEach(async () => {
    await h.prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  it('does not let a sign-in switch back on an account that was switched off by hand', async () => {
    const email = `switched-off${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({ where: { email }, data: { isActive: false } });

    const refused = await login(h, email).expect(403);
    expect(refused.body.error.code).toBe('ACCOUNT_SUSPENDED');
    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.isActive).toBe(false);
  });

  it('keeps an account switched off by hand off after an erasure request: sign-in cannot cancel it', async () => {
    const email = `erase-hand-off${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({ where: { email }, data: { isActive: false } });

    await h.suspension.requestErasure(email, { reason: 'Asked by email', actor: 'ops' });

    const refused = await login(h, email).expect(403);
    expect(refused.body.error.code).toBe('ACCOUNT_SUSPENDED');
    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.isActive).toBe(false);
    expect(user.deletionRequestedAt).not.toBeNull();
  });

  it('lets an operator switch back on an account that was switched off by hand', async () => {
    const email = `hand-off-lifted${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({ where: { email }, data: { isActive: false } });

    await h.suspension.lift(email, BY);

    await login(h, email).expect(200);
  });

  it('still cancels a pending deletion when the owner signs in again', async () => {
    const email = `pending-deletion${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({
      where: { email },
      data: { isActive: false, deletionRequestedAt: new Date() },
    });

    await login(h, email).expect(200);

    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.isActive).toBe(true);
    expect(user.deletionRequestedAt).toBeNull();
  });

  it('leaves a pending deletion pending when a suspension is lifted', async () => {
    const email = `suspended-and-leaving${DOMAIN}`;
    await createAccount(h, email);
    const requestedAt = new Date();
    await h.prisma.user.update({
      where: { email },
      data: { isActive: false, deletionRequestedAt: requestedAt },
    });

    await h.suspension.suspend(email, BY);
    await login(h, email).expect(403);
    const outcome = await h.suspension.lift(email, BY);

    expect(outcome).toMatchObject({ changed: true, deletionPending: true, notice: 'none' });
    expect(h.email.sendAccountRestoredEmail).not.toHaveBeenCalledWith(email, expect.anything());
    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.suspendedAt).toBeNull();
    expect(user.isActive).toBe(false);
    expect(user.deletionRequestedAt).toEqual(requestedAt);
  });

  it('reports, without changing anything, a pending deletion that is not a suspension', async () => {
    const email = `only-leaving${DOMAIN}`;
    await createAccount(h, email);
    await h.prisma.user.update({
      where: { email },
      data: { isActive: false, deletionRequestedAt: new Date() },
    });

    const outcome = await h.suspension.lift(email, BY);

    expect(outcome).toMatchObject({ changed: false, deletionPending: true });
    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.isActive).toBe(false);
  });

  it('refuses to suspend or lift an address that has no account', async () => {
    await expect(h.suspension.suspend(`nobody${DOMAIN}`, BY)).rejects.toThrow();
    await expect(h.suspension.lift(`nobody${DOMAIN}`, BY)).rejects.toThrow();
  });
});
