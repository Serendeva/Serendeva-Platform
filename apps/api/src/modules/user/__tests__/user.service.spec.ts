import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { BodyDetectService } from '../body-detect/body-detect.service';
import { AccountDeactivatedException, UserNotFoundException } from '../exceptions/user.exceptions';
import { UserService } from '../user.service';

type UserRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'CONSUMER';
  isVerified: boolean;
  isActive: boolean;
  passwordHash: string | null;
  skinTone: string | null;
  bodyDataConsentAt: Date | null;
  createdAt: Date;
};

function makeDeps(seed?: Partial<UserRow>) {
  const users = new Map<string, UserRow>();
  users.set('u1', {
    id: 'u1',
    email: 'a@b.test',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'CONSUMER',
    isVerified: true,
    isActive: true,
    passwordHash: '$argon2id$stored-hash',
    skinTone: null,
    bodyDataConsentAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...seed,
  });
  const prisma = {
    user: {
      findUnique: vi.fn(
        async ({ where: { id } }: { where: { id: string } }) => users.get(id) ?? null,
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; bodyDataConsentAt?: null };
          data: Record<string, unknown>;
        }) => {
          const row = users.get(where.id);
          if (!row || (where.bodyDataConsentAt === null && row.bodyDataConsentAt !== null)) {
            return { count: 0 };
          }
          Object.assign(row, data);
          return { count: 1 };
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
          const row = users.get(id);
          if (!row) {
            throw new Prisma.PrismaClientKnownRequestError('not found', {
              code: 'P2025',
              clientVersion: 'test',
            });
          }
          Object.assign(row, data);
          return row;
        },
      ),
    },
  };
  const bodyDetect = { cancelActive: vi.fn(async (): Promise<void> => undefined) };
  return {
    prisma,
    bodyDetect,
    service: new UserService(
      prisma as unknown as PrismaService,
      bodyDetect as unknown as BodyDetectService,
    ),
  };
}

describe('UserService', () => {
  let deps: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    deps = makeDeps();
  });

  it('getProfile reports bodyDataConsent=false when the column is null', async () => {
    const profile = await deps.service.getProfile('u1');
    expect(profile.bodyDataConsent).toBe(false);
    expect(profile.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(profile.skinTone).toBeNull();
  });

  it('getProfile reports bodyDataConsent=true when the column is set', async () => {
    deps = makeDeps({ bodyDataConsentAt: new Date('2026-02-02T00:00:00.000Z') });
    expect((await deps.service.getProfile('u1')).bodyDataConsent).toBe(true);
  });

  it('getProfile reports hasPassword=true for an account with a password', async () => {
    expect((await deps.service.getProfile('u1')).hasPassword).toBe(true);
  });

  it('getProfile reports hasPassword=false for a Google-only account (no password hash)', async () => {
    deps = makeDeps({ passwordHash: null });
    expect((await deps.service.getProfile('u1')).hasPassword).toBe(false);
  });

  it('never returns the password hash, only whether there is one', async () => {
    const fetched = await deps.service.getProfile('u1');
    const patched = await deps.service.updateProfile('u1', { firstName: 'Grace' });
    for (const profile of [fetched, patched]) {
      expect(profile).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(profile)).not.toContain('argon2id');
    }
    expect(patched.hasPassword).toBe(true);
  });

  it('asks the database for the hash only through the explicit field selection', async () => {
    await deps.service.getProfile('u1');
    expect(deps.prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ passwordHash: true }) }),
    );
  });

  it('getProfile throws UserNotFoundException for an unknown id', async () => {
    await expect(deps.service.getProfile('nope')).rejects.toBeInstanceOf(UserNotFoundException);
  });

  it('updateProfile writes only the provided keys and clears skinTone with null', async () => {
    await deps.service.updateProfile('u1', { firstName: 'Grace', skinTone: null });
    expect(deps.prisma.user.update).toHaveBeenCalledTimes(1);
    const arg = deps.prisma.user.update.mock.calls[0]?.[0] as { data: Record<string, unknown> };
    expect(arg.data).toEqual({ firstName: 'Grace', skinTone: null });
  });

  it('updateProfile with empty input returns the profile without calling update', async () => {
    const profile = await deps.service.updateProfile('u1', {});
    expect(deps.prisma.user.update).not.toHaveBeenCalled();
    expect(profile.firstName).toBe('Ada');
  });

  it('updateProfile maps P2025 to UserNotFoundException', async () => {
    await expect(deps.service.updateProfile('nope', { firstName: 'X' })).rejects.toBeInstanceOf(
      UserNotFoundException,
    );
  });

  it('setBodyDataConsent(true) stores a timestamp and returns it as ISO', async () => {
    const result = await deps.service.setBodyDataConsent('u1', true);
    expect(result.bodyDataConsent).toBe(true);
    expect(typeof result.grantedAt).toBe('string');
  });

  it('setBodyDataConsent(true) twice keeps the first grantedAt (conditional write, not read-then-write)', async () => {
    const first = await deps.service.setBodyDataConsent('u1', true);
    const second = await deps.service.setBodyDataConsent('u1', true);
    expect(second.grantedAt).toBe(first.grantedAt);
    const arg = deps.prisma.user.updateMany.mock.calls[0]?.[0] as {
      where: Record<string, unknown>;
    };
    expect(arg.where).toMatchObject({ id: 'u1', bodyDataConsentAt: null });
  });

  it('a grant that loses a race reports the stored timestamp, not its own', async () => {
    const racing = makeDeps();
    racing.prisma.user.updateMany.mockImplementationOnce(async () => {
      // another request granted first, between our read and our write
      await racing.prisma.user.update({
        where: { id: 'u1' },
        data: { bodyDataConsentAt: new Date('2026-02-02T00:00:00.000Z') },
      });
      return { count: 0 };
    });
    const result = await racing.service.setBodyDataConsent('u1', true);
    expect(result).toEqual({ bodyDataConsent: true, grantedAt: '2026-02-02T00:00:00.000Z' });
  });

  it('setBodyDataConsent(false) always writes null, even if the column reads null', async () => {
    const result = await deps.service.setBodyDataConsent('u1', false);
    expect(result).toEqual({ bodyDataConsent: false, grantedAt: null });
    expect(deps.prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('setBodyDataConsent(false) cancels a running body scan', async () => {
    await deps.service.setBodyDataConsent('u1', false);
    expect(deps.bodyDetect.cancelActive).toHaveBeenCalledWith('u1');
  });

  it('setBodyDataConsent(true) does not touch running scans', async () => {
    await deps.service.setBodyDataConsent('u1', true);
    expect(deps.bodyDetect.cancelActive).not.toHaveBeenCalled();
  });

  it('setBodyDataConsent(false) still succeeds when the scan cannot be cancelled', async () => {
    deps.bodyDetect.cancelActive.mockRejectedValueOnce(new Error('db down'));
    await expect(deps.service.setBodyDataConsent('u1', false)).resolves.toEqual({
      bodyDataConsent: false,
      grantedAt: null,
    });
  });

  it('setBodyDataConsent(true) throws AccountDeactivatedException for a deactivated user', async () => {
    deps = makeDeps({ isActive: false });
    await expect(deps.service.setBodyDataConsent('u1', true)).rejects.toBeInstanceOf(
      AccountDeactivatedException,
    );
  });

  it('setBodyDataConsent(false) is still allowed for a deactivated user', async () => {
    deps = makeDeps({ isActive: false, bodyDataConsentAt: new Date() });
    await expect(deps.service.setBodyDataConsent('u1', false)).resolves.toEqual({
      bodyDataConsent: false,
      grantedAt: null,
    });
  });

  it('setBodyDataConsent(false) clears the column', async () => {
    await deps.service.setBodyDataConsent('u1', true);
    const result = await deps.service.setBodyDataConsent('u1', false);
    expect(result).toEqual({ bodyDataConsent: false, grantedAt: null });
  });

  it('setBodyDataConsent throws UserNotFoundException for an unknown id', async () => {
    await expect(deps.service.setBodyDataConsent('nope', true)).rejects.toBeInstanceOf(
      UserNotFoundException,
    );
  });
});
