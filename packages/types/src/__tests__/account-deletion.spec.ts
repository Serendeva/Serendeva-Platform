import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  deleteAccountResponseSchema,
  deleteAccountSchema,
} from '../user';

describe('deleteAccountSchema', () => {
  it('accepts a password', () => {
    expect(deleteAccountSchema.safeParse({ password: 'hunter2hunter2' }).success).toBe(true);
  });

  it('accepts a Google ID token (accounts that have no password)', () => {
    expect(deleteAccountSchema.safeParse({ googleIdToken: 'eyJ.abc.def' }).success).toBe(true);
  });

  it('needs one proof of identity', () => {
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an empty password and an empty token', () => {
    expect(deleteAccountSchema.safeParse({ password: '' }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ googleIdToken: '' }).success).toBe(false);
  });

  it('accepts both together, and unknown keys are refused', () => {
    expect(deleteAccountSchema.safeParse({ password: 'x', googleIdToken: 'y' }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ password: 'x', extra: 1 }).success).toBe(false);
  });

  it('caps the password at the registration limit so a huge body is not hashed', () => {
    expect(deleteAccountSchema.safeParse({ password: 'x'.repeat(129) }).success).toBe(false);
  });
});

describe('deleteAccountResponseSchema', () => {
  it('carries when deletion was requested and when the data will be purged', () => {
    expect(
      deleteAccountResponseSchema.parse({
        status: 'PENDING_DELETION',
        requestedAt: '2026-10-21T10:00:00.000Z',
        purgeAt: '2026-11-20T10:00:00.000Z',
      }).status,
    ).toBe('PENDING_DELETION');
  });
});

describe('ACCOUNT_DELETION_GRACE_DAYS', () => {
  it('is the 30-day window from DATA_LIFECYCLE.md section 4', () => {
    expect(ACCOUNT_DELETION_GRACE_DAYS).toBe(30);
  });
});
