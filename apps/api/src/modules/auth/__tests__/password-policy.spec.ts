import { describe, expect, it } from 'vitest';
import { PasswordTooCommonException } from '../exceptions/auth.exceptions';
import { assertPasswordAcceptable, isCommonPassword } from '../password-policy';

describe('isCommonPassword', () => {
  it.each([
    'password123',
    'Password123',
    'PASSWORD123',
    '1234567890',
    '12345678901234',
    'qwertyuiop',
    'Qwerty12345',
    '1q2w3e4r5t',
    'iloveyou123',
    'letmein1234',
    'administrator',
  ])('rejects the well-known password %s whatever its letter case', (password) => {
    expect(isCommonPassword(password)).toBe(true);
  });

  it.each(['aaaaaaaaaa', 'ZZZZZZZZZZZZ', '0000000000', '9999999999'])(
    'rejects the single repeated character %s',
    (password) => {
      expect(isCommonPassword(password)).toBe(true);
    },
  );

  it.each(['1234567890', '0987654321', 'abcdefghij', 'jihgfedcba', '23456789012'])(
    'rejects the straight run %s',
    (password) => {
      expect(isCommonPassword(password)).toBe(true);
    },
  );

  it.each(['serendeva123', 'MySerendevaPass', 'SERENDEVA2026!'])(
    'rejects %s: it is built from the product name',
    (password) => {
      expect(isCommonPassword(password)).toBe(true);
    },
  );

  it.each([
    'SecureP@ss123',
    'correct horse battery staple',
    'tangerine-Walrus-47',
    'Xk9#mQ2$vL7pZ',
    'Colombo2026Rain',
  ])('accepts %s', (password) => {
    expect(isCommonPassword(password)).toBe(false);
  });

  it('does not treat a long password that merely contains a common word as common', () => {
    expect(isCommonPassword('my-password123-is-not-this-one-xyz')).toBe(false);
  });
});

describe('assertPasswordAcceptable', () => {
  it('throws a 400 PASSWORD_TOO_COMMON for a common password', () => {
    let error: unknown;
    try {
      assertPasswordAcceptable('password123');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(PasswordTooCommonException);
    expect((error as PasswordTooCommonException).getStatus()).toBe(400);
    expect((error as PasswordTooCommonException).code).toBe('PASSWORD_TOO_COMMON');
  });

  it('never puts the password in the error message', () => {
    expect(() => assertPasswordAcceptable('Password123')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('Password123') }),
    );
  });

  it('returns quietly for an acceptable password', () => {
    expect(() => assertPasswordAcceptable('Xk9#mQ2$vL7pZ')).not.toThrow();
  });
});
