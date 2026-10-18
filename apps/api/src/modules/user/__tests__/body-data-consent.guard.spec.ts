import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ConsentRequiredException, UserNotFoundException } from '../exceptions/user.exceptions';
import { BodyDataConsentGuard } from '../guards/body-data-consent.guard';

function makeGuard(row: { bodyDataConsentAt: Date | null } | null) {
  const prisma = { user: { findUnique: vi.fn(async () => row) } };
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

  it('looks the user up by the JWT user id and selects only the consent column', async () => {
    const { guard, context, prisma } = makeGuard({ bodyDataConsentAt: new Date() });
    await guard.canActivate(context);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: { bodyDataConsentAt: true },
    });
  });
});
