import { describe, expect, it, vi } from 'vitest';
import { ReauthenticationFailedException } from '../../auth/exceptions/auth.exceptions';
import { AccountDeletionService } from '../account-deletion.service';
import { UserNotFoundException } from '../exceptions/user.exceptions';

const DAY = 86_400_000;

function setup(
  opts: {
    updated?: number;
    existing?: { deletionRequestedAt: Date | null } | null;
    reauthFails?: boolean;
  } = {},
) {
  const prisma = {
    user: {
      updateMany: vi.fn(async () => ({ count: opts.updated ?? 1 })),
      findUnique: vi.fn(async () =>
        opts.existing === undefined
          ? { deletionRequestedAt: new Date('2026-10-01T00:00:00Z') }
          : opts.existing,
      ),
    },
  };
  const reauth = {
    confirm: vi.fn(async () => {
      if (opts.reauthFails) throw new ReauthenticationFailedException();
    }),
  };
  const tokens = { revokeAllForUser: vi.fn(async () => undefined) };
  const service = new AccountDeletionService(prisma as never, reauth as never, tokens as never);
  return { service, prisma, reauth, tokens };
}

describe('AccountDeletionService.request', () => {
  it('changes nothing unless the caller proves who they are', async () => {
    const { service, prisma, tokens } = setup({ reauthFails: true });
    await expect(service.request('u1', { password: 'bad' })).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('deactivates the account and stamps the request time, only while it is still active', async () => {
    const { service, prisma } = setup();
    await service.request('u1', { password: 'right' });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', isActive: true },
      data: { isActive: false, deletionRequestedAt: expect.any(Date) },
    });
  });

  it('ends every session by revoking all refresh tokens', async () => {
    const { service, tokens } = setup();
    await service.request('u1', { password: 'right' });
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1');
  });

  it('tells the client when the data will be purged: 30 days after the request', async () => {
    const { service } = setup();
    const res = await service.request('u1', { password: 'right' });
    expect(res.status).toBe('PENDING_DELETION');
    expect(new Date(res.purgeAt).getTime() - new Date(res.requestedAt).getTime()).toBe(30 * DAY);
  });

  it('is idempotent: a second request keeps the original date instead of restarting the clock', async () => {
    const { service, tokens } = setup({
      updated: 0,
      existing: { deletionRequestedAt: new Date('2026-10-01T00:00:00Z') },
    });
    const res = await service.request('u1', { password: 'right' });
    expect(res.requestedAt).toBe('2026-10-01T00:00:00.000Z');
    expect(res.purgeAt).toBe('2026-10-31T00:00:00.000Z');
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1');
  });

  it('reports an account that is gone', async () => {
    const { service } = setup({ updated: 0, existing: null });
    await expect(service.request('u1', { password: 'right' })).rejects.toBeInstanceOf(
      UserNotFoundException,
    );
  });
});
