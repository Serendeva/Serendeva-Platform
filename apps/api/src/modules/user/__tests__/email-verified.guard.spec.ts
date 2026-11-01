import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AccountDeactivatedException,
  EmailNotVerifiedException,
  UserNotFoundException,
} from '../exceptions/user.exceptions';
import { EmailVerifiedGuard } from '../guards/email-verified.guard';

function setup(row: { isVerified: boolean; isActive: boolean } | null, user?: { id: string }) {
  const prisma = { user: { findUnique: vi.fn(async (_args: unknown) => row) } };
  const guard = new EmailVerifiedGuard(prisma as never);
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
  return { prisma, run: () => guard.canActivate(context) };
}

describe('EmailVerifiedGuard', () => {
  it('lets a verified, active user through, reading the row (not the token)', async () => {
    const { prisma, run } = setup({ isVerified: true, isActive: true }, { id: 'usr_1' });
    await expect(run()).resolves.toBe(true);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'usr_1' },
      select: { isVerified: true, isActive: true },
    });
  });

  it('403s EMAIL_NOT_VERIFIED for an unverified user', async () => {
    const { run } = setup({ isVerified: false, isActive: true }, { id: 'usr_1' });
    await expect(run()).rejects.toBeInstanceOf(EmailNotVerifiedException);
  });

  it('403s for an account pending deletion', async () => {
    const { run } = setup({ isVerified: true, isActive: false }, { id: 'usr_1' });
    await expect(run()).rejects.toBeInstanceOf(AccountDeactivatedException);
  });

  it('404s for a user that no longer exists', async () => {
    const { run } = setup(null, { id: 'usr_1' });
    await expect(run()).rejects.toBeInstanceOf(UserNotFoundException);
  });

  it('fails closed with 401 when it runs without an authenticated user', async () => {
    const { prisma, run } = setup({ isVerified: true, isActive: true });
    await expect(run()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
