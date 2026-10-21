import * as crypto from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TokenService } from '../services/token.service';
import { InvalidRefreshTokenException } from '../exceptions/auth.exceptions';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';

function makeConfig(): ConfigService {
  const values: Record<string, unknown> = {
    'jwt.accessSecret': 'test-access-secret',
    'jwt.refreshSecret': 'test-refresh-secret',
    'jwt.accessTtl': 900,
    'jwt.refreshTtl': 604800,
  };
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) throw new Error(`Missing config key: ${key}`);
      return value;
    },
  } as unknown as ConfigService;
}

function makePrismaMock() {
  const rows = new Map<
    string,
    { tokenHash: string; familyId: string; userId: string; expiresAt: Date; revokedAt: Date | null }
  >();
  return {
    refreshToken: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: { tokenHash: string; familyId: string; userId: string; expiresAt: Date };
        }) => {
          const row = { ...data, revokedAt: null };
          rows.set(data.tokenHash, row);
          return row;
        },
      ),
      findUnique: vi.fn(
        async ({ where: { tokenHash } }: { where: { tokenHash: string } }) =>
          rows.get(tokenHash) ?? null,
      ),
      update: vi.fn(
        async ({
          where: { tokenHash },
          data,
        }: {
          where: { tokenHash: string };
          data: { revokedAt: Date };
        }) => {
          const row = rows.get(tokenHash);
          if (row) row.revokedAt = data.revokedAt;
          return row;
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
        }: {
          where: { familyId?: string; tokenHash?: string; revokedAt?: null };
        }) => {
          let count = 0;
          for (const row of rows.values()) {
            if (where.familyId !== undefined && row.familyId !== where.familyId) continue;
            if (where.tokenHash !== undefined && row.tokenHash !== where.tokenHash) continue;
            if (where.revokedAt === null && row.revokedAt) continue;
            row.revokedAt = new Date();
            count++;
          }
          return { count };
        },
      ),
    },
    user: {
      findUnique: vi.fn(async () => ({ id: 'usr_1', role: 'CONSUMER', isActive: true })),
    },
    __rows: rows,
  };
}

describe('TokenService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let service: TokenService;

  beforeEach(() => {
    prisma = makePrismaMock();
    service = new TokenService(prisma as unknown as PrismaService, makeConfig());
  });

  it('should issue an access + refresh token pair', async () => {
    const pair = await service.issueTokenPair({ id: 'usr_1', role: 'CONSUMER' });
    expect(pair.accessToken).toEqual(expect.any(String));
    expect(pair.refreshToken).toEqual(expect.any(String));
    expect(prisma.refreshToken.create).toHaveBeenCalledOnce();
  });

  it('should rotate a valid refresh token into a new pair and revoke the old one', async () => {
    const first = await service.issueTokenPair({ id: 'usr_1', role: 'CONSUMER' });
    const rotated = await service.rotateRefreshToken(first.refreshToken);
    expect(rotated.refreshToken).not.toEqual(first.refreshToken);
    // Rotation now claims the old token atomically via updateMany (the
    // TOCTOU fix), not the non-atomic single-row `update`.
    expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledOnce();
    const tokenHash = crypto.createHash('sha256').update(first.refreshToken).digest('hex');
    expect(prisma.__rows.get(tokenHash)?.revokedAt).not.toBeNull();
  });

  it('should revoke the whole family on reuse of an already-rotated token', async () => {
    const first = await service.issueTokenPair({ id: 'usr_1', role: 'CONSUMER' });
    const second = await service.rotateRefreshToken(first.refreshToken);

    // Replaying the now-revoked `first` token must fail AND kill the family...
    await expect(service.rotateRefreshToken(first.refreshToken)).rejects.toThrow();
    // ...so the legitimately-rotated `second` token is now also dead.
    await expect(service.rotateRefreshToken(second.refreshToken)).rejects.toThrow();
  });

  it('should be idempotent when revoking an unknown token', async () => {
    await expect(service.revokeRefreshToken('not-a-real-token')).resolves.toBeUndefined();
  });

  it('should reject the losing side of a concurrent rotation race without issuing a new pair', async () => {
    const first = await service.issueTokenPair({ id: 'usr_1', role: 'CONSUMER' });
    const tokenHash = crypto.createHash('sha256').update(first.refreshToken).digest('hex');
    const row = prisma.__rows.get(tokenHash);
    if (!row) throw new Error('test setup failed: row not found in mock store');

    // Simulate another concurrent request having already won the atomic
    // claim (real production concurrency is closed by Postgres row-level
    // locking on `UPDATE ... WHERE tokenHash = ? AND revokedAt IS NULL`,
    // which this synchronous mock can't reproduce — so we pre-seed the
    // "already revoked by the winner" state directly).
    row.revokedAt = new Date();

    const createCallsBefore = prisma.refreshToken.create.mock.calls.length;

    // This call's own updateMany claim (tokenHash, revokedAt: null) will
    // match zero rows since revokedAt is already set -> count: 0 -> the
    // losing-side branch must throw and must NOT issue a new pair.
    await expect(service.rotateRefreshToken(first.refreshToken)).rejects.toThrow(
      InvalidRefreshTokenException,
    );
    expect(prisma.refreshToken.create).toHaveBeenCalledTimes(createCallsBefore);
  });

  it('revokeAllForUser writes through a given transaction handle instead of its own client', async () => {
    const tx = { refreshToken: { updateMany: vi.fn(async () => ({ count: 2 })) } };
    await service.revokeAllForUser('usr_1', tx as never);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'usr_1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});
