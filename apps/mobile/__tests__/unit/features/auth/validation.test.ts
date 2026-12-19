import {
  validateChangePassword,
  validateLogin,
  validateRegister,
} from '../../../../src/features/auth/utils/validation';

const REGISTER = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  password: 'SecureP@ss123',
  confirmPassword: 'SecureP@ss123',
};

describe('validateLogin', () => {
  it('accepts valid credentials, trimming and lowercasing the email as the API does', () => {
    expect(
      validateLogin({ email: '  Ada@Example.com ', password: 'x' }),
    ).toEqual({
      ok: true,
      input: { email: 'ada@example.com', password: 'x' },
    });
  });

  it('never trims or alters the password', () => {
    const result = validateLogin({
      email: 'ada@example.com',
      password: '  spaced  ',
    });
    expect(result).toMatchObject({
      ok: true,
      input: { password: '  spaced  ' },
    });
  });

  it('reports both empty fields', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      ok: false,
      errors: {
        email: 'Enter a valid email address.',
        password: 'Enter your password.',
      },
    });
  });

  it('does not apply the registration length rule to an existing password', () => {
    expect(
      validateLogin({ email: 'ada@example.com', password: 'short' }).ok,
    ).toBe(true);
  });

  it('rejects a malformed email', () => {
    expect(validateLogin({ email: 'ada@', password: 'x' })).toMatchObject({
      ok: false,
      errors: { email: 'Enter a valid email address.' },
    });
  });
});

describe('validateRegister', () => {
  it('accepts a complete form and sends only what the API accepts', () => {
    const result = validateRegister({
      ...REGISTER,
      firstName: ' Ada ',
      email: 'Ada@Example.com',
    });
    // The API schema is strict: an extra `confirmPassword` key would be a 400.
    expect(result).toEqual({
      ok: true,
      input: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        password: 'SecureP@ss123',
      },
    });
  });

  it('requires at least 10 characters in the password', () => {
    expect(
      validateRegister({
        ...REGISTER,
        password: 'short',
        confirmPassword: 'short',
      }),
    ).toEqual({
      ok: false,
      errors: { password: 'Use at least 10 characters.' },
    });
  });

  it('requires the two passwords to match', () => {
    expect(
      validateRegister({ ...REGISTER, confirmPassword: 'SecureP@ss124' }),
    ).toEqual({
      ok: false,
      errors: { confirmPassword: 'Passwords do not match.' },
    });
  });

  it('reports a too-short password once, not also as a mismatch', () => {
    const result = validateRegister({
      ...REGISTER,
      password: 'short',
      confirmPassword: '',
    });
    expect(result).toEqual({
      ok: false,
      errors: { password: 'Use at least 10 characters.' },
    });
  });

  it('reports every empty field at once', () => {
    const result = validateRegister({
      firstName: '',
      lastName: '  ',
      email: '',
      password: '',
      confirmPassword: '',
    });
    expect(result).toEqual({
      ok: false,
      errors: {
        firstName: 'Enter your first name.',
        lastName: 'Enter your last name.',
        email: 'Enter a valid email address.',
        password: 'Use at least 10 characters.',
      },
    });
  });
});

describe('validateChangePassword', () => {
  const VALID = {
    currentPassword: 'old-passphrase',
    newPassword: 'new-passphrase',
    confirmPassword: 'new-passphrase',
  };

  it('accepts a complete form and sends only the two passwords', () => {
    expect(validateChangePassword(VALID)).toEqual({
      ok: true,
      input: {
        currentPassword: 'old-passphrase',
        newPassword: 'new-passphrase',
      },
    });
  });

  it('never trims or alters a password', () => {
    expect(
      validateChangePassword({
        currentPassword: '  old  ',
        newPassword: '  new-passphrase  ',
        confirmPassword: '  new-passphrase  ',
      }),
    ).toMatchObject({
      ok: true,
      input: { currentPassword: '  old  ', newPassword: '  new-passphrase  ' },
    });
  });

  it('asks for the current password, and a long enough new one', () => {
    expect(
      validateChangePassword({
        currentPassword: '',
        newPassword: 'short',
        confirmPassword: 'short',
      }),
    ).toEqual({
      ok: false,
      errors: {
        currentPassword: 'Enter your current password.',
        newPassword: 'Use at least 10 characters.',
      },
    });
  });

  it('holds the new password to the shared 128-character limit', () => {
    const long = 'x'.repeat(129);

    expect(
      validateChangePassword({
        ...VALID,
        newPassword: long,
        confirmPassword: long,
      }),
    ).toEqual({
      ok: false,
      errors: { newPassword: 'Use no more than 128 characters.' },
    });
  });

  it('wants the new password to differ from the current one', () => {
    expect(
      validateChangePassword({
        currentPassword: 'same-passphrase',
        newPassword: 'same-passphrase',
        confirmPassword: 'same-passphrase',
      }),
    ).toEqual({
      ok: false,
      errors: {
        newPassword: 'Choose a password different from your current one.',
      },
    });
  });

  it('wants the confirmation to match, but only once the new password is fine', () => {
    expect(
      validateChangePassword({ ...VALID, confirmPassword: 'different' }),
    ).toEqual({
      ok: false,
      errors: { confirmPassword: 'Passwords do not match.' },
    });
    expect(
      validateChangePassword({
        ...VALID,
        newPassword: 'short',
        confirmPassword: 'x',
      }),
    ).toEqual({
      ok: false,
      errors: { newPassword: 'Use at least 10 characters.' },
    });
  });
});
