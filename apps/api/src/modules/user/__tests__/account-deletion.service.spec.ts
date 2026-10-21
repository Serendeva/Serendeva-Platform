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
    datedRows?: number;
  } = {},
) {
  const prisma = {
    user: {
      updateMany: vi
        .fn()
        // First call: deactivate while active. Any later call: write a missing request date.
        .mockResolvedValueOnce({ count: opts.updated ?? 1 })
        .mockResolvedValue({ count: opts.datedRows ?? 1 }),
      findUnique: vi.fn(async () =>
        opts.existing === undefined
          ? { deletionRequestedAt: new Date('2026-10-01T00:00:00Z') }
          : opts.existing,
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  const reauth = {
    confirm: vi.fn(async () => {
      if (opts.reauthFails) throw new ReauthenticationFailedException();
    }),
  };
  const tokens = { revokeAllForUser: vi.fn(async () => undefined) };
  const events = { emit: vi.fn() };
  const service = new AccountDeletionService(
    prisma as never,
    reauth as never,
    tokens as never,
    events as never,
  );
  return { service, prisma, reauth, tokens, events };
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

  it('ends every session by revoking all refresh tokens, in the same transaction as the deactivation', async () => {
    const { service, tokens, prisma } = setup();
    await service.request('u1', { password: 'right' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // The transaction handle is passed on, so a login racing the request cannot slip between the two
    // writes and a crash cannot leave the account inactive with live refresh tokens.
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1', prisma);
  });

  it('tells live connections to close once the deactivation is committed', async () => {
    const { service, events } = setup();
    await service.request('u1', { password: 'right' });
    expect(events.emit).toHaveBeenCalledWith('user.deactivated', { userId: 'u1' });
  });

  it('does not announce a deactivation that failed', async () => {
    const { service, events } = setup({ reauthFails: true });
    await service.request('u1', { password: 'bad' }).catch(() => undefined);
    expect(events.emit).not.toHaveBeenCalled();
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
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1', expect.anything());
  });

  it('repairs an inactive account that has no request date, so the nightly purge can find it', async () => {
    const { service, prisma } = setup({ updated: 0, existing: { deletionRequestedAt: null } });
    const res = await service.request('u1', { password: 'right' });
    expect(prisma.user.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'u1', isActive: false, deletionRequestedAt: null },
      data: { deletionRequestedAt: expect.any(Date) },
    });
    expect(res.status).toBe('PENDING_DELETION');
  });

  it('reports an account that is gone', async () => {
    const { service } = setup({ updated: 0, existing: null });
    await expect(service.request('u1', { password: 'right' })).rejects.toBeInstanceOf(
      UserNotFoundException,
    );
  });
});
