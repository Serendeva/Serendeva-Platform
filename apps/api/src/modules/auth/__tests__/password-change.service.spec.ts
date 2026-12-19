import { Prisma } from '@serendeva/database';
import { AUTH_EVENT_TYPE } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import {
  PasswordTooCommonException,
  PasswordUnchangedException,
  ReauthenticationFailedException,
} from '../exceptions/auth.exceptions';
import { PasswordChangeService } from '../services/password-change.service';
import { ReauthService } from '../services/reauth.service';

const INPUT = { currentPassword: 'OldSecureP@ss1', newPassword: 'NewSecureP@ss1' };
const ROW = {
  id: 'u1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
};

function setup(
  opts: {
    reauthFails?: boolean;
    updateError?: unknown;
    eventError?: unknown;
    emailError?: unknown;
    listenerError?: unknown;
    reauth?: Pick<ReauthService, 'confirm'>;
  } = {},
) {
  const tx = {
    user: {
      update: vi.fn(async () => {
        if (opts.updateError) throw opts.updateError;
        return ROW;
      }),
    },
    authEvent: {
      create: vi.fn(async () => {
        if (opts.eventError) throw opts.eventError;
        return { id: 'evt_1' };
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const reauth = opts.reauth ?? {
    confirm: vi.fn(async () => {
      if (opts.reauthFails) throw new ReauthenticationFailedException();
    }),
  };
  const passwords = { hash: vi.fn(async (plain: string) => `hashed:${plain}`) };
  const tokens = {
    revokeAllForUser: vi.fn(async () => undefined),
    issueTokenPair: vi.fn(async () => ({ accessToken: 'new.access', refreshToken: 'new.refresh' })),
  };
  const events = {
    emitAsync: vi.fn(async (): Promise<unknown[]> => {
      if (opts.listenerError) throw opts.listenerError;
      return [];
    }),
  };
  const email = {
    sendPasswordChangedEmail: vi.fn(async (): Promise<void> => {
      if (opts.emailError) throw opts.emailError;
    }),
  };
  const service = new PasswordChangeService(
    prisma as never,
    reauth as never,
    passwords as never,
    tokens as never,
    events as never,
    email as never,
  );
  return { service, prisma, tx, reauth, passwords, tokens, events, email };
}

const order = (mock: { mock: { invocationCallOrder: number[] } }): number =>
  mock.mock.invocationCallOrder[0] ?? Number.NaN;

describe('PasswordChangeService.change', () => {
  it('refuses a common new password before the current one is checked or anything is hashed', async () => {
    const { service, reauth, passwords, prisma } = setup();
    const err = await service
      .change('u1', { currentPassword: 'OldSecureP@ss1', newPassword: 'Password123' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PasswordTooCommonException);
    expect((err as PasswordTooCommonException).getStatus()).toBe(400);
    expect(reauth.confirm).not.toHaveBeenCalled();
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('proves the current password through the shared re-authentication step', async () => {
    const { service, reauth } = setup();
    await service.change('u1', INPUT);
    expect(reauth.confirm).toHaveBeenCalledWith('u1', { password: INPUT.currentPassword });
  });

  it('changes nothing unless the caller proves the current password', async () => {
    const { service, passwords, prisma, tokens, events, email } = setup({ reauthFails: true });
    const err = await service.change('u1', INPUT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReauthenticationFailedException);
    expect((err as ReauthenticationFailedException).getStatus()).toBe(403);
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
    expect(events.emitAsync).not.toHaveBeenCalled();
    expect(email.sendPasswordChangedEmail).not.toHaveBeenCalled();
  });

  it('gives a Google-only account (no password hash) the same refusal as a wrong password', async () => {
    // The real ReauthService, so this is the whole proof path rather than a stub of it.
    const attempts = {
      enforceBackoff: vi.fn(async () => undefined),
      recordFailure: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    const reauth = new ReauthService(
      { user: { findUnique: vi.fn(async () => ({ passwordHash: null })) } } as never,
      { verify: vi.fn(async () => true) } as never,
      attempts as never,
      { confirmLinkedAccount: vi.fn() } as never,
    );
    const { service, tx, tokens } = setup({ reauth });
    await expect(service.change('u1', INPUT)).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
    expect(attempts.recordFailure).toHaveBeenCalledWith('u1');
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
  });

  it('refuses a new password equal to the current one (400 PASSWORD_UNCHANGED) before spending any hashing or counting an attempt', async () => {
    const { service, reauth, passwords, prisma } = setup();
    const err = await service
      .change('u1', { currentPassword: 'SamePassw0rd!', newPassword: 'SamePassw0rd!' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PasswordUnchangedException);
    expect((err as PasswordUnchangedException).getStatus()).toBe(400);
    expect((err as PasswordUnchangedException).code).toBe('PASSWORD_UNCHANGED');
    expect(reauth.confirm).not.toHaveBeenCalled();
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('stores an Argon2id hash of the new password and selects only the public user fields back', async () => {
    const { service, passwords, tx } = setup();
    await service.change('u1', INPUT);
    expect(passwords.hash).toHaveBeenCalledWith(INPUT.newPassword);
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { passwordHash: `hashed:${INPUT.newPassword}` },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isVerified: true,
      },
    });
  });

  it('ends every old session inside the same transaction as the password write', async () => {
    const { service, tokens, tx, prisma } = setup();
    await service.change('u1', INPUT);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1', tx);
  });

  it('revokes the old families before it issues the fresh pair, so the new session is not revoked with them', async () => {
    const { service, tokens } = setup();
    await service.change('u1', INPUT);
    expect(order(tokens.revokeAllForUser)).toBeLessThan(order(tokens.issueTokenPair));
  });

  it('answers with a fresh token pair and the public user, in the shape login returns', async () => {
    const { service, tokens } = setup();
    const result = await service.change('u1', INPUT);
    expect(tokens.issueTokenPair).toHaveBeenCalledWith({ id: 'u1', role: 'CONSUMER' });
    expect(result).toEqual({
      user: ROW,
      accessToken: 'new.access',
      refreshToken: 'new.refresh',
    });
    expect(Object.keys(result.user)).not.toContain('passwordHash');
  });

  it('writes a PASSWORD_CHANGE audit row with where it came from, in the same transaction', async () => {
    const { service, tx } = setup();
    await service.change('u1', INPUT, { ip: '203.0.113.9', userAgent: 'jest' });
    expect(tx.authEvent.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        type: AUTH_EVENT_TYPE.PASSWORD_CHANGE,
        ip: '203.0.113.9',
        userAgent: 'jest',
      },
    });
  });

  it('announces the change so push tokens are forgotten, only after the sessions are replaced', async () => {
    const { service, events, tokens } = setup();
    await service.change('u1', INPUT);
    expect(events.emitAsync).toHaveBeenCalledWith('user.password-reset', { userId: 'u1' });
    expect(order(tokens.issueTokenPair)).toBeLessThan(order(events.emitAsync));
  });

  it('waits for the listeners, so the phone that asked can register its push token again straight after the answer', async () => {
    let finishCleanup: () => void = () => undefined;
    const { service, events } = setup();
    events.emitAsync.mockImplementationOnce(
      () =>
        new Promise<unknown[]>((resolve) => {
          finishCleanup = () => resolve([]);
        }),
    );
    let answered = false;
    const pending = service.change('u1', INPUT).then(() => {
      answered = true;
    });
    await vi.waitFor(() => expect(events.emitAsync).toHaveBeenCalled());
    expect(answered).toBe(false);
    finishCleanup();
    await pending;
    expect(answered).toBe(true);
  });

  it('still succeeds when a listener of the announcement fails', async () => {
    const { service, email } = setup({ listenerError: new Error('listener broke') });
    const result = await service.change('u1', INPUT);
    expect(result.accessToken).toBe('new.access');
    expect(email.sendPasswordChangedEmail).toHaveBeenCalledTimes(1);
  });

  it('sends the notice to the account address, carrying no link or secret', async () => {
    const { service, email } = setup();
    await service.change('u1', INPUT);
    expect(email.sendPasswordChangedEmail).toHaveBeenCalledTimes(1);
    expect(email.sendPasswordChangedEmail).toHaveBeenCalledWith('ada@example.com');
  });

  it('still succeeds when the notice email cannot be sent', async () => {
    const { service, events } = setup({ emailError: new Error('smtp down') });
    const result = await service.change('u1', INPUT);
    expect(result.accessToken).toBe('new.access');
    expect(events.emitAsync).toHaveBeenCalledTimes(1);
  });

  it('does not issue tokens, announce or email when the write fails', async () => {
    const { service, tokens, events, email } = setup({ eventError: new Error('db down') });
    await expect(service.change('u1', INPUT)).rejects.toThrow('db down');
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
    expect(events.emitAsync).not.toHaveBeenCalled();
    expect(email.sendPasswordChangedEmail).not.toHaveBeenCalled();
  });

  it('answers 403 like any failed confirmation when the account vanished between the proof and the write', async () => {
    const gone = new Prisma.PrismaClientKnownRequestError('gone', {
      code: 'P2025',
      clientVersion: 'test',
    });
    const { service, tokens } = setup({ updateError: gone });
    await expect(service.change('u1', INPUT)).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
    expect(tokens.issueTokenPair).not.toHaveBeenCalled();
  });
});
