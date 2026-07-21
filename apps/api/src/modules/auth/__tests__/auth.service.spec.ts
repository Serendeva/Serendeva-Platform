import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import {
  EmailAlreadyRegisteredException,
  InvalidCredentialsException,
} from '../exceptions/auth.exceptions';

function makeDeps() {
  const users = new Map<
    string,
    {
      id: string;
      email: string;
      passwordHash: string;
      firstName: string;
      lastName: string;
      role: string;
      isVerified: boolean;
      isActive: boolean;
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
          data: { email: string; passwordHash: string; firstName: string; lastName: string };
        }) => {
          const row = {
            id: `usr_${users.size + 1}`,
            role: 'CONSUMER',
            isVerified: false,
            isActive: true,
            ...data,
          };
          users.set(data.email, row);
          return row;
        },
      ),
      update: vi.fn(async () => undefined),
    },
  };
  const password = {
    hash: vi.fn(async (p: string) => `hashed:${p}`),
    verify: vi.fn(async (hash: string, p: string) => hash === `hashed:${p}`),
  };
  const tokens = {
    issueTokenPair: vi.fn(async () => ({ accessToken: 'access.jwt', refreshToken: 'refresh.jwt' })),
  };
  const redisStore = new Map<string, string>();
  const cache = {
    client: {
      get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => {
        redisStore.set(k, v);
        return 'OK';
      }),
      del: vi.fn(async (k: string) => {
        redisStore.delete(k);
        return 1;
      }),
      incr: vi.fn(async (k: string) => {
        const n = Number(redisStore.get(k) ?? '0') + 1;
        redisStore.set(k, String(n));
        return n;
      }),
      expire: vi.fn(async () => 1),
    },
  };
  return { prisma, password, tokens, cache };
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
      deps.cache as never,
    );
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

  it('should reject login for an unknown email without revealing that', async () => {
    await expect(service.login({ email: 'nobody@x.com', password: 'whatever1' })).rejects.toThrow(
      InvalidCredentialsException,
    );
  });
});
