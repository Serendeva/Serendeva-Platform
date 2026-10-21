import { describe, expect, it, vi } from 'vitest';
import {
  InvalidCredentialsException,
  ReauthBackoffException,
  ReauthenticationFailedException,
} from '../exceptions/auth.exceptions';
import { DUMMY_PASSWORD_HASH } from '../auth.constants';
import { ReauthService } from '../services/reauth.service';

function setup(
  opts: {
    user?: { passwordHash: string | null } | null;
    passwordOk?: boolean;
    googleLinked?: boolean;
    backoff?: boolean;
  } = {},
) {
  const prisma = {
    user: {
      findUnique: vi.fn(async () =>
        opts.user === undefined ? { passwordHash: 'hash' } : opts.user,
      ),
    },
  };
  const passwords = { verify: vi.fn(async () => opts.passwordOk ?? true) };
  const attempts = {
    enforceBackoff: vi.fn(async () => {
      if (opts.backoff) throw new InvalidCredentialsException();
    }),
    recordFailure: vi.fn(async () => undefined),
    clear: vi.fn(async () => undefined),
  };
  const google = { confirmLinkedAccount: vi.fn(async () => opts.googleLinked ?? true) };
  const service = new ReauthService(
    prisma as never,
    passwords as never,
    attempts as never,
    google as never,
  );
  return { service, prisma, passwords, attempts, google };
}

describe('ReauthService.confirm', () => {
  it('accepts the right password and forgets earlier failures', async () => {
    const { service, passwords, attempts } = setup();
    await expect(service.confirm('u1', { password: 'right' })).resolves.toBeUndefined();
    expect(passwords.verify).toHaveBeenCalledWith('hash', 'right');
    expect(attempts.clear).toHaveBeenCalledWith('u1');
  });

  it('refuses a wrong password with 403 (a 401 would make the app log the user out) and counts it', async () => {
    const { service, attempts } = setup({ passwordOk: false });
    const err = await service.confirm('u1', { password: 'wrong' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReauthenticationFailedException);
    expect((err as ReauthenticationFailedException).getStatus()).toBe(403);
    expect(attempts.recordFailure).toHaveBeenCalledWith('u1');
  });

  it('does not even check the password while the account is backing off, and says so with a 429 (not a misleading 403)', async () => {
    const { service, passwords } = setup({ backoff: true });
    const err = await service.confirm('u1', { password: 'right' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReauthBackoffException);
    expect((err as ReauthBackoffException).getStatus()).toBe(429);
    expect(passwords.verify).not.toHaveBeenCalled();
  });

  it('spends the same hashing time on an account with no password (Google-only) as on a wrong one', async () => {
    const { service, passwords } = setup({ user: { passwordHash: null } });
    await expect(service.confirm('u1', { password: 'anything' })).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
    expect(passwords.verify).toHaveBeenCalledWith(DUMMY_PASSWORD_HASH, 'anything');
  });

  it('accepts a Google ID token that belongs to this very account', async () => {
    const { service, google, passwords } = setup({ user: { passwordHash: null } });
    await expect(service.confirm('u1', { googleIdToken: 'tok' })).resolves.toBeUndefined();
    expect(google.confirmLinkedAccount).toHaveBeenCalledWith('u1', 'tok');
    expect(passwords.verify).not.toHaveBeenCalled();
  });

  it('refuses a Google ID token for some other Google account', async () => {
    const { service, attempts } = setup({ googleLinked: false });
    await expect(service.confirm('u1', { googleIdToken: 'tok' })).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
    expect(attempts.recordFailure).toHaveBeenCalledWith('u1');
  });

  it('lets a valid Google token stand in when the password is wrong', async () => {
    const { service } = setup({ passwordOk: false, googleLinked: true });
    await expect(
      service.confirm('u1', { password: 'wrong', googleIdToken: 'tok' }),
    ).resolves.toBeUndefined();
  });

  it('refuses a user that does not exist', async () => {
    const { service } = setup({ user: null });
    await expect(service.confirm('ghost', { password: 'x' })).rejects.toBeInstanceOf(
      ReauthenticationFailedException,
    );
  });
});
