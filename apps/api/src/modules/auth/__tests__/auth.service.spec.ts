import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@serendeva/database';
import { AuthService } from '../services/auth.service';
import { LoginAttemptService } from '../services/login-attempt.service';
import {
  EmailAlreadyRegisteredException,
  InvalidCredentialsException,
} from '../exceptions/auth.exceptions';
import { PasswordTooCommonException } from '../exceptions/auth.exceptions';

function makeDeps() {
  const users = new Map<
    string,
    {
      id: string;
      email: string;
      passwordHash: string | null;
      firstName: string;
      lastName: string;
      role: string;
      isVerified: boolean;
      isActive: boolean;
      deletionRequestedAt: Date | null;
      suspendedAt: Date | null;
    }
  >();
  const prisma = {
    user: {
      findUnique: vi.fn(
        async ({ where: { email } }: { where: { email: string } }) => users.get(email) ?? null,
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { email: string; passwordHash: string | null; firstName: string; lastName: string };
        }) => {
          const row = {
            id: `usr_${users.size + 1}`,
            role: 'CONSUMER',
            isVerified: false,
            isActive: true,
            deletionRequestedAt: null,
            suspendedAt: null,
            ...data,
          };
          users.set(data.email, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = [...users.values()].find((u) => u.id === id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return row;
        },
      ),
    },
    __users: users,
  };
  const password = {
    hash: vi.fn(async (p: string) => `hashed:${p}`),
    verify: vi.fn(async (hash: string, p: string) => hash === `hashed:${p}`),
  };
  const tokens = {
    issueTokenPair: vi.fn(async () => ({ accessToken: 'access.jwt', refreshToken: 'refresh.jwt' })),
  };
  const redisStore = new Map<string, string>();
  // key -> absolute expiry timestamp (ms), set by `expire()`; used to back a realistic `ttl()`.
  const redisExpiry = new Map<string, number>();
  const cache = {
    client: {
      get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => {
        redisStore.set(k, v);
        return 'OK';
      }),
      del: vi.fn(async (k: string) => {
        redisStore.delete(k);
        redisExpiry.delete(k);
        return 1;
      }),
      incr: vi.fn(async (k: string) => {
        const n = Number(redisStore.get(k) ?? '0') + 1;
        redisStore.set(k, String(n));
        return n;
      }),
      expire: vi.fn(async (k: string, seconds: number) => {
        redisExpiry.set(k, Date.now() + seconds * 1000);
        return 1;
      }),
      ttl: vi.fn(async (k: string) => {
        const expiresAt = redisExpiry.get(k);
        if (expiresAt === undefined) return -2; // ioredis: key does not exist
        const remaining = Math.ceil((expiresAt - Date.now()) / 1000);
        return Math.max(remaining, 0);
      }),
    },
  };
  const verification = { requestEmailVerification: vi.fn(async () => undefined) };
  return { prisma, password, tokens, cache, verification };
}

describe('AuthService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: AuthService;

  beforeEach(() => {
    deps = makeDeps();
    service = new AuthService(
      deps.prisma as never,
      deps.password as never,
      deps.tokens as never,
      new LoginAttemptService(deps.cache as never),
      deps.verification as never,
    );
  });

  it('should refuse a common password before it looks anything up or hashes it', async () => {
    const err = await service
      .register({ email: 'a@b.com', password: 'Password123', firstName: 'A', lastName: 'B' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PasswordTooCommonException);
    expect((err as PasswordTooCommonException).getStatus()).toBe(400);
    expect(deps.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(deps.password.hash).not.toHaveBeenCalled();
  });

  it('should register a new user and return tokens', async () => {
    const result = await service.register({
      email: 'a@b.com',
      password: 'SecureP@ss123',
      firstName: 'Dimath',
      lastName: 'J',
    });
    expect(result.user.email).toBe('a@b.com');
    expect(result.accessToken).toBe('access.jwt');
    expect(deps.password.hash).toHaveBeenCalledWith('SecureP@ss123');
  });

  it('should reject registering an already-used email', async () => {
    await service.register({
      email: 'a@b.com',
      password: 'SecureP@ss123',
      firstName: 'Dimath',
      lastName: 'J',
    });
    await expect(
      service.register({
        email: 'a@b.com',
        password: 'Other@Pass1',
        firstName: 'X',
        lastName: 'Y',
      }),
    ).rejects.toThrow(EmailAlreadyRegisteredException);
  });

  it('should log in with correct credentials', async () => {
    await service.register({
      email: 'a@b.com',
      password: 'SecureP@ss123',
      firstName: 'Dimath',
      lastName: 'J',
    });
    const result = await service.login({ email: 'a@b.com', password: 'SecureP@ss123' });
    expect(result.accessToken).toBe('access.jwt');
  });

  it('should reject login with wrong password', async () => {
    await service.register({
      email: 'a@b.com',
      password: 'SecureP@ss123',
      firstName: 'Dimath',
      lastName: 'J',
    });
    await expect(service.login({ email: 'a@b.com', password: 'wrong' })).rejects.toThrow(
      InvalidCredentialsException,
    );
  });

  it('should reject login for a Google-only user (null passwordHash) with the same timing profile as a real wrong-password attempt', async () => {
    await deps.prisma.user.create({
      data: { email: 'google-only@b.com', passwordHash: null, firstName: 'G', lastName: 'U' },
    });
    await expect(
      service.login({ email: 'google-only@b.com', password: 'whatever1' }),
    ).rejects.toThrow(InvalidCredentialsException);
    // Must still pay for a dummy verify -- rejecting immediately here would let response
    // latency distinguish "Google-only account" from the other two rejection paths above.
    expect(deps.password.verify).toHaveBeenCalledTimes(1);
    expect(deps.password.verify).toHaveBeenCalledWith(expect.any(String), 'whatever1');
  });

  it('should reject login for an unknown email without revealing that', async () => {
    await expect(service.login({ email: 'nobody@x.com', password: 'whatever1' })).rejects.toThrow(
      InvalidCredentialsException,
    );
  });

  it('should run a dummy password verify on unknown-email login so latency matches the wrong-password path', async () => {
    await expect(service.login({ email: 'nobody@x.com', password: 'whatever1' })).rejects.toThrow(
      InvalidCredentialsException,
    );
    // The `!user` fast path must still pay for a verify — otherwise its latency leaks
    // account existence relative to the wrong-password-on-real-account path.
    expect(deps.password.verify).toHaveBeenCalledTimes(1);
    expect(deps.password.verify).toHaveBeenCalledWith(expect.any(String), 'whatever1');
  });

  it('maps a create-time unique violation (P2002) to EmailAlreadyRegisteredException', async () => {
    // Simulate the TOCTOU race directly: findUnique still misses (as it would for a
    // concurrent registration reading before the other's insert commits), but the
    // insert itself collides. This must go through create's catch branch, not the
    // findUnique pre-check — asserting call count below pins it to that path.
    deps.prisma.user.create.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`email`)',
        {
          code: 'P2002',
          clientVersion: '5.20.0',
        },
      );
    });

    await expect(
      service.register({
        email: 'racer@b.com',
        password: 'Other@Pass1',
        firstName: 'X',
        lastName: 'Y',
      }),
    ).rejects.toThrow(EmailAlreadyRegisteredException);

    // Proves the rejection came from create's catch, not the findUnique pre-check.
    expect(deps.prisma.user.create).toHaveBeenCalledTimes(1);
  });

  it('should enforce exponential backoff after 5 recorded failures, rejecting even a correct password', async () => {
    await service.register({
      email: 'backoff@b.com',
      password: 'SecureP@ss123',
      firstName: 'Dimath',
      lastName: 'J',
    });

    for (let i = 0; i < 5; i += 1) {
      await expect(service.login({ email: 'backoff@b.com', password: 'wrong' })).rejects.toThrow(
        InvalidCredentialsException,
      );
    }

    deps.password.verify.mockClear();

    // The 6th attempt uses the CORRECT password — if it's still rejected, and verify()
    // was never called, the rejection came from enforceBackoff, not a password mismatch.
    await expect(
      service.login({ email: 'backoff@b.com', password: 'SecureP@ss123' }),
    ).rejects.toThrow(InvalidCredentialsException);
    expect(deps.password.verify).not.toHaveBeenCalled();
  });

  it('answers a suspended account in its backoff window like any other: 401, never the suspension (#310)', async () => {
    await service.register({
      email: 'suspended-backoff@b.com',
      password: 'SecureP@ss123',
      firstName: 'S',
      lastName: 'B',
    });
    Object.assign(deps.prisma.__users.get('suspended-backoff@b.com') ?? {}, {
      suspendedAt: new Date(),
      isActive: false,
    });
    for (let i = 0; i < 5; i += 1) {
      await expect(
        service.login({ email: 'suspended-backoff@b.com', password: 'wrong' }),
      ).rejects.toThrow(InvalidCredentialsException);
    }

    await expect(
      service.login({ email: 'suspended-backoff@b.com', password: 'SecureP@ss123' }),
    ).rejects.toThrow(InvalidCredentialsException);
  });

  it('should reactivate a deletion-pending account and clear deletionRequestedAt on successful login', async () => {
    await deps.prisma.user.create({
      data: {
        email: 'pending-deletion@b.com',
        passwordHash: 'hashed:SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      },
    });
    const row = [...deps.prisma.__users.values()].find(
      (u: { email: string }) => u.email === 'pending-deletion@b.com',
    );
    if (!row) throw new Error('fixture row not found');
    Object.assign(row, { isActive: false, deletionRequestedAt: new Date() });

    const result = await service.login({
      email: 'pending-deletion@b.com',
      password: 'SecureP@ss123',
    });

    expect(result.accessToken).toBe('access.jwt');
    expect(row.isActive).toBe(true);
    expect(row.deletionRequestedAt).toBeNull();
  });

  it('refuses to sign in to an account the nightly purge has already started erasing, and does not reactivate it', async () => {
    await deps.prisma.user.create({
      data: {
        email: 'being-erased@b.com',
        passwordHash: 'hashed:SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      },
    });
    const row = [...deps.prisma.__users.values()].find(
      (u: { email: string }) => u.email === 'being-erased@b.com',
    );
    if (!row) throw new Error('fixture row not found');
    Object.assign(row, {
      isActive: false,
      deletionRequestedAt: new Date(),
      purgeStartedAt: new Date(),
    });
    deps.prisma.user.update.mockClear();

    await expect(
      service.login({ email: 'being-erased@b.com', password: 'SecureP@ss123' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsException);
    expect(row.isActive).toBe(false);
    expect(deps.prisma.user.update).not.toHaveBeenCalled();
  });

  it('reactivates only while the purge has not claimed the account and no suspension landed: the write itself is conditional, so a claim or a suspension between the read and the write wins', async () => {
    await deps.prisma.user.create({
      data: {
        email: 'race@b.com',
        passwordHash: 'hashed:SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      },
    });
    const row = [...deps.prisma.__users.values()].find(
      (u: { email: string }) => u.email === 'race@b.com',
    );
    if (!row) throw new Error('fixture row not found');
    Object.assign(row, { isActive: false, deletionRequestedAt: new Date() });

    await service.login({ email: 'race@b.com', password: 'SecureP@ss123' });
    expect(deps.prisma.user.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: row.id, suspendedAt: null, purgeStartedAt: null } }),
    );
  });

  it('maps a lost reactivation race (the purge claimed the account in between) to invalid credentials', async () => {
    await deps.prisma.user.create({
      data: {
        email: 'lost-race@b.com',
        passwordHash: 'hashed:SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      },
    });
    const row = [...deps.prisma.__users.values()].find(
      (u: { email: string }) => u.email === 'lost-race@b.com',
    );
    if (!row) throw new Error('fixture row not found');
    Object.assign(row, { isActive: false, deletionRequestedAt: new Date() });
    deps.prisma.user.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: 'x' }),
    );

    await expect(
      service.login({ email: 'lost-race@b.com', password: 'SecureP@ss123' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsException);
  });

  it('should trigger the initial verification email on register, recording who asked (#309)', async () => {
    await service.register(
      { email: 'verify-me@b.com', password: 'SecureP@ss123', firstName: 'A', lastName: 'B' },
      { ip: '203.0.113.7', userAgent: 'Serendeva/1.0 (iOS)' },
    );
    expect(deps.verification.requestEmailVerification).toHaveBeenCalledWith(
      'usr_1',
      'verify-me@b.com',
      '203.0.113.7',
      'Serendeva/1.0 (iOS)',
    );
  });
});
