import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EmailDeliveryFailedException,
  PasswordTooCommonException,
} from '../exceptions/auth.exceptions';
import { EmailDeliveryError } from '../services/email.service';
import { VerificationService } from '../services/verification.service';

function makeDeps() {
  const redisStore = new Map<string, string>();
  const cache = {
    client: {
      set: vi.fn(async (k: string, v: string, ..._args: unknown[]) => {
        redisStore.set(k, v);
        return 'OK';
      }),
      get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
      del: vi.fn(async (k: string) => {
        redisStore.delete(k);
        return 1;
      }),
    },
  };
  const users = new Map([
    ['usr_1', { id: 'usr_1', email: 'a@b.com', isVerified: false, passwordHash: 'old-hash' }],
  ]);
  const prisma = {
    user: {
      findUnique: vi.fn(
        async ({ where: { email, id } }: { where: { email?: string; id?: string } }) =>
          email
            ? ([...users.values()].find((u) => u.email === email) ?? null)
            : (users.get(id ?? '') ?? null),
      ),
      update: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const u = users.get(id);
          if (!u) throw new Error(`test setup failed: unknown user id ${id}`);
          Object.assign(u, data);
          return u;
        },
      ),
    },
    authEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'evt_1',
        ...data,
      })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const passwords = { hash: vi.fn(async (p: string) => `hashed:${p}`) };
  const tokens = { revokeAllForUser: vi.fn(async () => undefined) };
  const email = {
    sendVerificationEmail: vi.fn(async (_to: string, _link: string): Promise<void> => undefined),
    sendPasswordResetEmail: vi.fn(async (_to: string, _link: string): Promise<void> => undefined),
  };
  const config = { get: vi.fn(() => 'http://localhost:3000') };
  return { cache, prisma, users, passwords, tokens, email, config };
}

function extractToken(link: string): string {
  const token = new URL(link).searchParams.get('token');
  if (!token) throw new Error('test setup failed: link has no token param');
  return token;
}

describe('VerificationService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: VerificationService;

  beforeEach(() => {
    deps = makeDeps();
    service = new VerificationService(
      deps.prisma as never,
      deps.cache as never,
      deps.passwords as never,
      deps.tokens as never,
      deps.email as never,
      deps.config as never,
      { emit: vi.fn() } as never,
    );
  });

  it('keeps the reset link usable when the chosen password is refused as too common', async () => {
    await service.requestPasswordReset('a@b.com');
    const link = deps.email.sendPasswordResetEmail.mock.calls[0]?.[1] as string;
    const token = extractToken(link);

    const err = await service
      .consumePasswordReset('a@b.com', token, 'Password123')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PasswordTooCommonException);
    expect(deps.passwords.hash).not.toHaveBeenCalled();
    expect(deps.prisma.user.update).not.toHaveBeenCalled();

    // The same link still works with a better password.
    await service.consumePasswordReset('a@b.com', token, 'NewSecureP@ss1');
    expect(deps.prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('should send a verification email and consume its token to mark the user verified', async () => {
    await service.requestEmailVerification('usr_1', 'a@b.com');

    expect(deps.email.sendVerificationEmail).toHaveBeenCalledTimes(1);
    const [to, link] = deps.email.sendVerificationEmail.mock.calls[0];
    expect(to).toBe('a@b.com');

    await service.consumeEmailVerification('a@b.com', extractToken(link));

    expect(deps.prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'usr_1' },
      data: { isVerified: true },
    });
  });

  it('should reject an invalid verification token', async () => {
    await service.requestEmailVerification('usr_1', 'a@b.com');
    await expect(
      service.consumeEmailVerification('a@b.com', 'not-the-right-token'),
    ).rejects.toThrow();
  });

  it('should silently no-op requestPasswordReset for an unknown email (no email sent, no event logged)', async () => {
    await service.requestPasswordReset('nobody@x.com');
    expect(deps.email.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(deps.prisma.authEvent.create).not.toHaveBeenCalled();
  });

  it('should reset the password and revoke all refresh-token families on success', async () => {
    await service.requestPasswordReset('a@b.com');
    const [to, link] = deps.email.sendPasswordResetEmail.mock.calls[0];
    expect(to).toBe('a@b.com');

    await service.consumePasswordReset('a@b.com', extractToken(link), 'NewSecureP@ss1');

    expect(deps.prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'usr_1' },
      data: { passwordHash: 'hashed:NewSecureP@ss1' },
    });
    expect(deps.tokens.revokeAllForUser).toHaveBeenCalledWith('usr_1');
  });
});

describe('VerificationService when the mail provider fails', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: VerificationService;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    deps = makeDeps();
    service = new VerificationService(
      deps.prisma as never,
      deps.cache as never,
      deps.passwords as never,
      deps.tokens as never,
      deps.email as never,
      deps.config as never,
      { emit: vi.fn() } as never,
    );
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const provider = new EmailDeliveryError('Resend rejected the email: HTTP 500');

  describe('forgot-password (must not reveal whether the account exists)', () => {
    it('answers the same for an existing account as for an unknown one when the send rejects', async () => {
      deps.email.sendPasswordResetEmail.mockRejectedValue(provider);
      const unknown = await service.requestPasswordReset('nobody@x.com').then(
        () => 'resolved',
        () => 'rejected',
      );
      const existing = await service.requestPasswordReset('a@b.com').then(
        () => 'resolved',
        () => 'rejected',
      );
      expect(existing).toBe('resolved');
      expect(existing).toBe(unknown);
    });

    it('does not wait for the provider, so an existing account is not slower than an unknown one', async () => {
      deps.email.sendPasswordResetEmail.mockImplementation(
        () => new Promise<void>(() => undefined),
      );
      await expect(service.requestPasswordReset('a@b.com')).resolves.toBeUndefined();
      expect(deps.email.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    });

    it('survives a sender that throws before returning a promise', async () => {
      deps.email.sendPasswordResetEmail.mockImplementation(() => {
        throw new Error('boom');
      });
      await expect(service.requestPasswordReset('a@b.com')).resolves.toBeUndefined();
    });

    it('logs the failure with the user id only: no address, no link, no token', async () => {
      deps.email.sendPasswordResetEmail.mockRejectedValue(provider);
      await service.requestPasswordReset('a@b.com');
      await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).toContain('usr_1');
      expect(line).toContain('HTTP 500');
      expect(line).not.toContain('a@b.com');
      expect(line).not.toContain('token=');
    });
  });

  describe('register (the account already exists when the mail is sent)', () => {
    it('still completes when the send rejects, and keeps the token so resend can work', async () => {
      deps.email.sendVerificationEmail.mockRejectedValue(provider);
      await expect(service.requestEmailVerification('usr_1', 'a@b.com')).resolves.toBeUndefined();
      expect(deps.cache.client.set).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    });

    it('does not wait for the provider', async () => {
      deps.email.sendVerificationEmail.mockImplementation(() => new Promise<void>(() => undefined));
      await expect(service.requestEmailVerification('usr_1', 'a@b.com')).resolves.toBeUndefined();
    });
  });

  describe('resend-verification (the user asked for this mail)', () => {
    it('reports 503 EMAIL_DELIVERY_FAILED instead of pretending it was sent', async () => {
      deps.email.sendVerificationEmail.mockRejectedValue(provider);
      const failure = await service.resendEmailVerification('usr_1').catch((err: unknown) => err);
      expect(failure).toBeInstanceOf(EmailDeliveryFailedException);
      expect((failure as EmailDeliveryFailedException).getStatus()).toBe(503);
      expect((failure as EmailDeliveryFailedException).code).toBe('EMAIL_DELIVERY_FAILED');
      expect(String((failure as Error).message)).not.toContain('Resend');
    });

    it('logs the cause without the address', async () => {
      deps.email.sendVerificationEmail.mockRejectedValue(provider);
      await service.resendEmailVerification('usr_1').catch(() => undefined);
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).toContain('HTTP 500');
      expect(line).not.toContain('a@b.com');
    });

    it('sends nothing for an account that is already verified', async () => {
      const user = deps.users.get('usr_1');
      if (user) user.isVerified = true;
      await service.resendEmailVerification('usr_1');
      expect(deps.email.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('resolves when the send goes through', async () => {
      await expect(service.resendEmailVerification('usr_1')).resolves.toBeUndefined();
      expect(deps.email.sendVerificationEmail).toHaveBeenCalledTimes(1);
    });
  });
});
