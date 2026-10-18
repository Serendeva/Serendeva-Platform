import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { UserNotFoundException } from '../exceptions/user.exceptions';
import { UserService } from '../user.service';

type UserRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'CONSUMER';
  isVerified: boolean;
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
  return { prisma, service: new UserService(prisma as unknown as PrismaService) };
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

  it('setBodyDataConsent(true) twice keeps the first grantedAt', async () => {
    const first = await deps.service.setBodyDataConsent('u1', true);
    const second = await deps.service.setBodyDataConsent('u1', true);
    expect(second.grantedAt).toBe(first.grantedAt);
    expect(deps.prisma.user.update).toHaveBeenCalledTimes(1);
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
