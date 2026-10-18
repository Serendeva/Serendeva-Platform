import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  AccountDeactivatedException,
  ConsentRequiredException,
  UserNotFoundException,
} from '../exceptions/user.exceptions';
import { BodyDataConsentGuard } from '../guards/body-data-consent.guard';

function makeGuard(row: { bodyDataConsentAt: Date | null; isActive?: boolean } | null) {
  const prisma = {
    user: { findUnique: vi.fn(async () => (row ? { isActive: true, ...row } : null)) },
  };
  const guard = new BodyDataConsentGuard(prisma as unknown as PrismaService);
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ user: { id: 'u1', role: 'CONSUMER' } }) }),
  } as unknown as ExecutionContext;
  return { guard, context, prisma };
}

describe('BodyDataConsentGuard', () => {
  it('allows when bodyDataConsentAt is set', async () => {
    const { guard, context } = makeGuard({ bodyDataConsentAt: new Date() });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('throws CONSENT_REQUIRED when consent is null', async () => {
    const { guard, context } = makeGuard({ bodyDataConsentAt: null });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ConsentRequiredException);
  });

  it('throws USER_NOT_FOUND when the user row is missing', async () => {
    const { guard, context } = makeGuard(null);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UserNotFoundException);
  });

  it('looks the user up by the JWT user id and selects only consent and active flag', async () => {
    const { guard, context, prisma } = makeGuard({ bodyDataConsentAt: new Date() });
    await guard.canActivate(context);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: { bodyDataConsentAt: true, isActive: true },
    });
  });

  it('throws ACCOUNT_DEACTIVATED for a deactivated user even with consent on file', async () => {
    const { guard, context } = makeGuard({ bodyDataConsentAt: new Date(), isActive: false });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(AccountDeactivatedException);
  });

  it('throws Unauthorized (not a 500) when no authenticated user is on the request', async () => {
    const { guard, prisma } = makeGuard({ bodyDataConsentAt: new Date() });
    const context = {
      switchToHttp: () => ({ getRequest: () => ({}) }),
    } as unknown as ExecutionContext;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
