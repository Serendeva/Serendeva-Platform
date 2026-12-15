import { describe, expect, it } from 'vitest';
import {
  AUTH_EVENT_TYPE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '../index';

const valid = { currentPassword: 'OldSecureP@ss1', newPassword: 'NewSecureP@ss1' };

describe('changePasswordSchema', () => {
  it('accepts the current and a new password', () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it('needs both fields', () => {
    expect(changePasswordSchema.safeParse({ newPassword: valid.newPassword }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: valid.currentPassword }).success).toBe(
      false,
    );
  });

  it('holds the new password to the same 10 to 128 character rule as register and reset', () => {
    const tooShort = { ...valid, newPassword: 'x'.repeat(9) };
    const tooLong = { ...valid, newPassword: 'x'.repeat(129) };
    expect(changePasswordSchema.safeParse(tooShort).success).toBe(false);
    expect(changePasswordSchema.safeParse(tooLong).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...valid, newPassword: 'x'.repeat(10) }).success).toBe(
      true,
    );

    const register = { email: 'a@b.com', password: 'x'.repeat(9), firstName: 'A', lastName: 'B' };
    const reset = { email: 'a@b.com', token: 'x'.repeat(32), newPassword: 'x'.repeat(9) };
    expect(registerSchema.safeParse(register).success).toBe(false);
    expect(resetPasswordSchema.safeParse(reset).success).toBe(false);
  });

  it('keeps the minimum at 10 and does not hold sign-in to it, so accounts made under the old 8-character rule still get in', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10);
    expect(PASSWORD_MAX_LENGTH).toBe(128);
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x'.repeat(8) }).success).toBe(true);
  });

  it('does not hold the current password to the new-password length rule (older accounts may differ)', () => {
    expect(changePasswordSchema.safeParse({ ...valid, currentPassword: 'x' }).success).toBe(true);
  });

  it('rejects an empty current password and caps it at 128 so a huge body is never hashed', () => {
    expect(changePasswordSchema.safeParse({ ...valid, currentPassword: '' }).success).toBe(false);
    expect(
      changePasswordSchema.safeParse({ ...valid, currentPassword: 'x'.repeat(129) }).success,
    ).toBe(false);
  });

  it('refuses unknown keys', () => {
    expect(changePasswordSchema.safeParse({ ...valid, email: 'a@b.com' }).success).toBe(false);
  });
});

describe('AUTH_EVENT_TYPE', () => {
  it('records a password change next to verification and reset', () => {
    expect(AUTH_EVENT_TYPE.PASSWORD_CHANGE).toBe('PASSWORD_CHANGE');
  });
});
