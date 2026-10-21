import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { JwtStrategy } from '../strategies/jwt.strategy';

function setup(row: { isActive: boolean; role: string } | null) {
  const prisma = { user: { findUnique: vi.fn(async () => row) } };
  const config = { get: () => 'test-secret' };
  return { prisma, strategy: new JwtStrategy(config as never, prisma as never) };
}

const access = { sub: 'u1', role: 'CONSUMER' as const, jti: 'j', type: 'access' as const };

describe('JwtStrategy.validate', () => {
  it('lets an active account through', async () => {
    const { strategy } = setup({ isActive: true, role: 'CONSUMER' });
    await expect(strategy.validate(access)).resolves.toEqual({ id: 'u1', role: 'CONSUMER' });
  });

  it('takes the role from the database, so a role change applies before the token expires', async () => {
    const { strategy } = setup({ isActive: true, role: 'ADMIN' });
    await expect(strategy.validate(access)).resolves.toEqual({ id: 'u1', role: 'ADMIN' });
  });

  it('rejects the access token of an account pending deletion, so it stops working at once', async () => {
    const { strategy } = setup({ isActive: false, role: 'CONSUMER' });
    await expect(strategy.validate(access)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token whose account no longer exists', async () => {
    const { strategy } = setup(null);
    await expect(strategy.validate(access)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a refresh token used as an access token without touching the database', async () => {
    const { strategy, prisma } = setup({ isActive: true, role: 'CONSUMER' });
    await expect(strategy.validate({ ...access, type: 'refresh' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
