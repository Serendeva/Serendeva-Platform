import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAuthService } from '../services/google-auth.service';
import { TokenService } from '../services/token.service';
import { InvalidGoogleTokenException } from '../exceptions/auth.exceptions';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';

const verifyIdToken = vi.fn();

vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({ verifyIdToken })),
}));

function makeConfig(): ConfigService {
  return {
    get: (key: string) => (key === 'google.clientId' ? 'test-client-id' : undefined),
  } as unknown as ConfigService;
}

interface UserRow {
  id: string;
  email: string;
  passwordHash: string | null;
  firstName: string;
  lastName: string;
  role: string;
  isVerified: boolean;
}

function makePrismaMock() {
  const users = new Map<string, UserRow>();
  const links = new Map<string, { provider: string; providerAccountId: string; userId: string }>();
  let seq = 0;

  const prisma = {
    user: {
      findUnique: vi.fn(
        async ({ where: { email } }: { where: { email: string } }) =>
          [...users.values()].find((u) => u.email === email) ?? null,
      ),
      create: vi.fn(
        async ({ data }: { data: Omit<UserRow, 'id' | 'role'> & { role?: string } }) => {
          const row: UserRow = { id: `usr_${++seq}`, role: 'CONSUMER', ...data };
          users.set(row.id, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({ where: { id }, data }: { where: { id: string }; data: Partial<UserRow> }) => {
          const row = users.get(id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return row;
        },
      ),
    },
    oAuthAccount: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { provider_providerAccountId: { provider: string; providerAccountId: string } };
        }) => {
          const key = `${where.provider_providerAccountId.provider}:${where.provider_providerAccountId.providerAccountId}`;
          const link = links.get(key);
          if (!link) return null;
          return { ...link, user: users.get(link.userId) };
        },
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { provider: string; providerAccountId: string; userId: string };
        }) => {
          links.set(`${data.provider}:${data.providerAccountId}`, data);
          return { id: `link_${++seq}`, createdAt: new Date(), ...data };
        },
      ),
    },
    $transaction: vi.fn(async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)),
    __users: users,
    __links: links,
  };
  return prisma;
}

describe('GoogleAuthService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let tokens: TokenService;
  let service: GoogleAuthService;

  beforeEach(() => {
    verifyIdToken.mockReset();
    prisma = makePrismaMock();
    tokens = {
      issueTokenPair: vi.fn(async () => ({
        accessToken: 'access.jwt',
        refreshToken: 'refresh.jwt',
      })),
    } as unknown as TokenService;
    service = new GoogleAuthService(prisma as unknown as PrismaService, tokens, makeConfig());
  });

  function payload(overrides: Record<string, unknown> = {}): void {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        email: 'new@gmail.com',
        email_verified: true,
        given_name: 'Dimath',
        family_name: 'J',
        ...overrides,
      }),
    });
  }

  it('creates a new user on first sign-in', async () => {
    payload();
    const result = await service.signIn('valid.id.token');
    expect(result.user.email).toBe('new@gmail.com');
    expect(result.user.isVerified).toBe(true);
    expect(result.accessToken).toBe('access.jwt');
    expect(prisma.__users.size).toBe(1);
    expect(prisma.__links.size).toBe(1);
  });

  it('auto-links to an existing password user with a matching verified email', async () => {
    prisma.__users.set('usr_existing', {
      id: 'usr_existing',
      email: 'existing@gmail.com',
      passwordHash: 'hashed:something',
      firstName: 'Old',
      lastName: 'Name',
      role: 'CONSUMER',
      isVerified: false,
    });
    payload({ email: 'existing@gmail.com', sub: 'google-sub-2' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_existing');
    expect(result.user.isVerified).toBe(true);
    expect(prisma.__links.size).toBe(1);
  });

  it('resolves via the existing OAuthAccount on repeat sign-in without duplicating rows', async () => {
    payload();
    await service.signIn('valid.id.token');
    expect(prisma.__users.size).toBe(1);

    await service.signIn('valid.id.token');
    expect(prisma.__users.size).toBe(1);
    expect(prisma.__links.size).toBe(1);
  });

  it('rejects an unverified email', async () => {
    payload({ email_verified: false });
    await expect(service.signIn('valid.id.token')).rejects.toThrow(InvalidGoogleTokenException);
  });

  it('rejects a token that fails verification', async () => {
    verifyIdToken.mockRejectedValue(new Error('bad signature'));
    await expect(service.signIn('garbage')).rejects.toThrow(InvalidGoogleTokenException);
  });
});
