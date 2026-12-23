import { ConfigService } from '@nestjs/config';
import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAuthService } from '../services/google-auth.service';
import { TokenService } from '../services/token.service';
import {
  AccountSuspendedException,
  InvalidGoogleTokenException,
} from '../exceptions/auth.exceptions';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';

function p2002(message: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code: 'P2002',
    clientVersion: '5.20.0',
  });
}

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
  isActive: boolean;
  deletionRequestedAt: Date | null;
  purgeStartedAt?: Date | null;
  suspendedAt?: Date | null;
}

/** A row as the database returns it: a nullable column the fixture left out reads as null. */
function asStored(row: UserRow | undefined): UserRow | null {
  return row ? { purgeStartedAt: null, suspendedAt: null, ...row } : null;
}

function makePrismaMock() {
  const users = new Map<string, UserRow>();
  const links = new Map<string, { provider: string; providerAccountId: string; userId: string }>();
  let seq = 0;

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where: { email } }: { where: { email: string } }) =>
        asStored([...users.values()].find((u) => u.email === email)),
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Partial<Omit<UserRow, 'id'>> & Pick<UserRow, 'email' | 'firstName' | 'lastName'>;
        }) => {
          const row: UserRow = {
            id: `usr_${++seq}`,
            role: 'CONSUMER',
            passwordHash: null,
            isVerified: false,
            isActive: true,
            deletionRequestedAt: null,
            suspendedAt: null,
            ...data,
          };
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
          return { ...link, user: asStored(users.get(link.userId)) };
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
      revokeAllForUser: vi.fn(async () => undefined),
    } as unknown as TokenService;
    service = new GoogleAuthService(prisma as unknown as PrismaService, tokens, makeConfig());
  });

  function payload(overrides: Record<string, unknown> = {}): void {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        iat: Math.floor(Date.now() / 1000),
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

  it('auto-links to an existing account by email match (Google email_verified claim trusted)', async () => {
    prisma.__users.set('usr_existing', {
      id: 'usr_existing',
      email: 'existing@gmail.com',
      passwordHash: 'hashed:something',
      firstName: 'Old',
      lastName: 'Name',
      role: 'CONSUMER',
      isVerified: false,
      isActive: true,
      deletionRequestedAt: null,
    });
    payload({ email: 'existing@gmail.com', sub: 'google-sub-2' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_existing');
    expect(result.user.isVerified).toBe(true);
    expect(prisma.__links.size).toBe(1);
  });

  it('invalidates the stale password and revokes existing sessions when auto-linking to an unverified account (pre-hijacking mitigation)', async () => {
    // Simulates an attacker having pre-registered the victim's email with a password of
    // their own choosing before the victim ever signs up -- our /auth/register issues
    // tokens immediately without requiring email verification first, so this account
    // exists and is fully functional, just unverified.
    prisma.__users.set('usr_prehijacked', {
      id: 'usr_prehijacked',
      email: 'victim@gmail.com',
      passwordHash: 'hashed:attacker-chosen-password',
      firstName: 'Attacker',
      lastName: 'Set',
      role: 'CONSUMER',
      isVerified: false,
      isActive: true,
      deletionRequestedAt: null,
    });
    payload({ email: 'victim@gmail.com', sub: 'google-sub-victim' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_prehijacked');
    // The attacker's password must no longer work -- Google is now the sole auth path.
    expect(prisma.__users.get('usr_prehijacked')?.passwordHash).toBeNull();
    // Any session the attacker already holds must be killed.
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('usr_prehijacked');
  });

  it('secures a pre-hijacked account before creating the OAuthAccount link, not after (crash-safety ordering)', async () => {
    // Pins the write order itself, not just the end state -- a future refactor that swaps
    // the two writes back would still leave both eventually true in the happy path, but
    // would reintroduce the crash-window bug this test is designed to catch: if the
    // process died right after oAuthAccount.create, the account would be permanently
    // linked but unsecured (every later signIn takes the fast OAuthAccount path and never
    // re-enters this code to retry the security write).
    prisma.__users.set('usr_order', {
      id: 'usr_order',
      email: 'order@gmail.com',
      passwordHash: 'hashed:attacker-password',
      firstName: 'A',
      lastName: 'B',
      role: 'CONSUMER',
      isVerified: false,
      isActive: true,
      deletionRequestedAt: null,
    });
    payload({ email: 'order@gmail.com', sub: 'google-sub-order' });

    prisma.oAuthAccount.create.mockImplementationOnce(() => {
      throw new Error('simulated crash before the link is created');
    });

    await expect(service.signIn('valid.id.token')).rejects.toThrow(
      'simulated crash before the link is created',
    );

    // Despite the thrown error, the security write must have already committed --
    // proving it ran BEFORE the (failed) link creation, not after.
    expect(prisma.__users.get('usr_order')?.passwordHash).toBeNull();
    expect(prisma.__users.get('usr_order')?.isVerified).toBe(true);
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('usr_order');
    expect(prisma.__links.size).toBe(0);
  });

  it('revokes sessions before marking the account secured, not after (mirrors the link-ordering test one step earlier)', async () => {
    // Same crash-safety concern as the test above, one step earlier in the sequence: if
    // revokeAllForUser ran AFTER user.update instead of before, a crash between them would
    // leave isVerified already true (so a retry skips this branch entirely) with the
    // attacker's sessions never revoked -- permanently, since this branch can't re-run once
    // isVerified flips. Pin the order directly rather than only checking end state, which
    // would pass identically regardless of which write came first.
    prisma.__users.set('usr_order2', {
      id: 'usr_order2',
      email: 'order2@gmail.com',
      passwordHash: 'hashed:attacker-password',
      firstName: 'A',
      lastName: 'B',
      role: 'CONSUMER',
      isVerified: false,
      isActive: true,
      deletionRequestedAt: null,
    });
    payload({ email: 'order2@gmail.com', sub: 'google-sub-order2' });

    prisma.user.update.mockImplementationOnce(() => {
      throw new Error('simulated crash before isVerified/passwordHash commit');
    });

    await expect(service.signIn('valid.id.token')).rejects.toThrow(
      'simulated crash before isVerified/passwordHash commit',
    );

    // Despite the thrown error, revokeAllForUser must have already been called --
    // proving it ran BEFORE the (failed) update, not after.
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('usr_order2');
    // The password is untouched in the store since the update itself never committed --
    // this test is about ORDER, not about the update eventually succeeding.
    expect(prisma.__users.get('usr_order2')?.passwordHash).toBe('hashed:attacker-password');
  });

  it('resolves a concurrent new-user creation race (P2002) instead of surfacing a raw error', async () => {
    // Simulates two concurrent Google sign-ins (or a Google sign-in racing a plain
    // /auth/register) for the same brand-new email: both see no existing user at
    // findUnique time, both attempt to create one, and the loser hits Prisma's unique
    // constraint on User.email. The pre-existing row simulates the winner having already
    // committed by the time our create races.
    prisma.__users.set('usr_racer', {
      id: 'usr_racer',
      email: 'racer@gmail.com',
      passwordHash: null,
      firstName: 'Racer',
      lastName: 'Winner',
      role: 'CONSUMER',
      isVerified: true,
      isActive: true,
      deletionRequestedAt: null,
    });
    // Force the FIRST findUnique (before we'd know about the race) to miss, exactly as it
    // would have at the real moment this request read the table.
    prisma.user.findUnique.mockImplementationOnce(async () => null);
    prisma.user.create.mockImplementationOnce(() => {
      throw p2002('Unique constraint failed on the fields: (`email`)');
    });
    payload({ email: 'racer@gmail.com', sub: 'google-sub-racer' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_racer');
    expect(prisma.__links.size).toBe(1);
  });

  it('resolves a concurrent identical-link race (P2002) instead of surfacing a raw error', async () => {
    // Two concurrent sign-ins for the same Google account both resolve the same existing
    // user and both attempt to create the identical OAuthAccount row; the loser hits
    // Prisma's unique constraint on (provider, providerAccountId).
    prisma.__users.set('usr_link_race', {
      id: 'usr_link_race',
      email: 'linkrace@gmail.com',
      passwordHash: null,
      firstName: 'Link',
      lastName: 'Race',
      role: 'CONSUMER',
      isVerified: true,
      isActive: true,
      deletionRequestedAt: null,
    });
    prisma.oAuthAccount.create.mockImplementationOnce(() => {
      throw p2002('Unique constraint failed on the fields: (`provider`,`providerAccountId`)');
    });
    payload({ email: 'linkrace@gmail.com', sub: 'google-sub-linkrace' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_link_race');
  });

  it('does not touch passwordHash or revoke sessions when auto-linking to an already-verified account', async () => {
    prisma.__users.set('usr_verified', {
      id: 'usr_verified',
      email: 'verified@gmail.com',
      passwordHash: 'hashed:real-owners-password',
      firstName: 'Real',
      lastName: 'Owner',
      role: 'CONSUMER',
      isVerified: true,
      isActive: true,
      deletionRequestedAt: null,
    });
    payload({ email: 'verified@gmail.com', sub: 'google-sub-verified' });

    await service.signIn('valid.id.token');

    expect(prisma.__users.get('usr_verified')?.passwordHash).toBe('hashed:real-owners-password');
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('reactivates a deletion-pending account on Google sign-in (cancels the pending deletion)', async () => {
    prisma.__users.set('usr_deletion_pending', {
      id: 'usr_deletion_pending',
      email: 'pending@gmail.com',
      passwordHash: null,
      firstName: 'Pending',
      lastName: 'Deletion',
      role: 'CONSUMER',
      isVerified: true,
      isActive: false,
      deletionRequestedAt: new Date(),
    });
    payload({ email: 'pending@gmail.com', sub: 'google-sub-pending' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_deletion_pending');
    const row = prisma.__users.get('usr_deletion_pending');
    expect(row?.isActive).toBe(true);
    expect(row?.deletionRequestedAt).toBeNull();
  });

  it('refuses a suspended account on a repeat Google sign-in (#310)', async () => {
    payload();
    const first = await service.signIn('valid.id.token');
    Object.assign(prisma.__users.get(first.user.id) ?? {}, {
      suspendedAt: new Date(),
      isActive: false,
    });

    await expect(service.signIn('valid.id.token')).rejects.toThrow(AccountSuspendedException);

    expect(tokens.issueTokenPair).toHaveBeenCalledTimes(1);
    expect(prisma.__users.get(first.user.id)?.isActive).toBe(false);
  });

  it('refuses to link a suspended account, before changing anything (#310)', async () => {
    prisma.__users.set('usr_suspended', {
      id: 'usr_suspended',
      email: 'suspended@gmail.com',
      passwordHash: 'hashed:owners-password',
      firstName: 'S',
      lastName: 'U',
      role: 'CONSUMER',
      isVerified: false,
      isActive: false,
      deletionRequestedAt: null,
      suspendedAt: new Date(),
    });
    payload({ email: 'suspended@gmail.com', sub: 'google-sub-suspended' });

    await expect(service.signIn('valid.id.token')).rejects.toThrow(AccountSuspendedException);

    expect(prisma.__links.size).toBe(0);
    expect(prisma.__users.get('usr_suspended')?.passwordHash).toBe('hashed:owners-password');
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
  });

  it('does not switch on an account that was switched off by hand (no pending deletion) (#310)', async () => {
    prisma.__users.set('usr_off', {
      id: 'usr_off',
      email: 'off@gmail.com',
      passwordHash: null,
      firstName: 'O',
      lastName: 'F',
      role: 'CONSUMER',
      isVerified: true,
      isActive: false,
      deletionRequestedAt: null,
    });
    payload({ email: 'off@gmail.com', sub: 'google-sub-off' });

    await expect(service.signIn('valid.id.token')).rejects.toThrow(AccountSuspendedException);

    expect(prisma.__users.get('usr_off')?.isActive).toBe(false);
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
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

  describe('reactivation and re-confirmation', () => {
    function seedLinkedUser(overrides: Partial<UserRow> = {}): UserRow {
      const user: UserRow = {
        id: 'usr_linked',
        email: 'new@gmail.com',
        passwordHash: null,
        firstName: 'Dimath',
        lastName: 'J',
        role: 'CONSUMER',
        isVerified: true,
        isActive: true,
        deletionRequestedAt: null,
        ...overrides,
      };
      prisma.__users.set(user.id, user);
      prisma.__links.set('google:google-sub-1', {
        provider: 'google',
        providerAccountId: 'google-sub-1',
        userId: user.id,
      });
      return user;
    }

    it('cancels a pending deletion when an already-linked Google user signs in again', async () => {
      seedLinkedUser({ isActive: false, deletionRequestedAt: new Date('2026-10-01T00:00:00Z') });
      payload();
      await service.signIn('id-token');
      const stored = prisma.__users.get('usr_linked');
      expect(stored?.isActive).toBe(true);
      expect(stored?.deletionRequestedAt).toBeNull();
    });

    it('refuses a Google sign-in for an account the purge has started erasing', async () => {
      seedLinkedUser({
        isActive: false,
        deletionRequestedAt: new Date('2026-09-01T00:00:00Z'),
        purgeStartedAt: new Date(),
      });
      payload();
      await expect(service.signIn('id-token')).rejects.toBeInstanceOf(InvalidGoogleTokenException);
      expect(prisma.__users.get('usr_linked')?.isActive).toBe(false);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a claimed account before changing anything about it (no password wipe, no session revocation)', async () => {
      // First-link path: the Google identity is not linked yet, the email matches an unverified account.
      prisma.__users.set('usr_unlinked', {
        id: 'usr_unlinked',
        email: 'new@gmail.com',
        passwordHash: 'hash',
        firstName: 'A',
        lastName: 'B',
        role: 'CONSUMER',
        isVerified: false,
        isActive: false,
        deletionRequestedAt: new Date('2026-09-01T00:00:00Z'),
        purgeStartedAt: new Date(),
      });
      payload();
      await expect(service.signIn('id-token')).rejects.toBeInstanceOf(InvalidGoogleTokenException);
      expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
      expect(prisma.__users.get('usr_unlinked')?.passwordHash).toBe('hash');
    });

    it('reactivates with a conditional write, so a purge claim or a suspension landing in between wins', async () => {
      seedLinkedUser({ isActive: false, deletionRequestedAt: new Date('2026-10-01T00:00:00Z') });
      payload();
      await service.signIn('id-token');
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'usr_linked', purgeStartedAt: null, suspendedAt: null },
        }),
      );
    });

    it('maps a lost reactivation race to a refused sign-in', async () => {
      seedLinkedUser({ isActive: false, deletionRequestedAt: new Date('2026-10-01T00:00:00Z') });
      payload();
      prisma.user.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('not found', {
          code: 'P2025',
          clientVersion: 'x',
        }),
      );
      await expect(service.signIn('id-token')).rejects.toBeInstanceOf(InvalidGoogleTokenException);
    });

    it('confirms an ID token that belongs to the given account', async () => {
      seedLinkedUser();
      payload();
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(true);
    });

    it('does not confirm a token for a different Google account', async () => {
      seedLinkedUser();
      payload({ sub: 'someone-else' });
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(false);
    });

    it('does not confirm a Google account linked to another user', async () => {
      seedLinkedUser({ id: 'usr_other' });
      payload();
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(false);
    });

    it('does not confirm a token issued more than 5 minutes ago (an old or leaked token is not proof)', async () => {
      seedLinkedUser();
      payload({ iat: Math.floor(Date.now() / 1000) - 6 * 60 });
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(false);
    });

    it('does not confirm a token with no issue time', async () => {
      seedLinkedUser();
      payload({ iat: undefined });
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(false);
    });

    it('does not confirm an invalid token', async () => {
      seedLinkedUser();
      verifyIdToken.mockRejectedValue(new Error('bad token'));
      await expect(service.confirmLinkedAccount('usr_linked', 'id-token')).resolves.toBe(false);
    });

    it('does not create or modify anything while confirming', async () => {
      seedLinkedUser();
      payload();
      await service.confirmLinkedAccount('usr_linked', 'id-token');
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });
});
