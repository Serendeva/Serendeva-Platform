import { beforeEach, describe, expect, it, vi } from 'vitest';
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
