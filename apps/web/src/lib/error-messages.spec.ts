import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it } from 'vitest';
import {
  ERROR_MESSAGES,
  FALLBACK_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  errorMessageFor,
} from './error-messages';

const apiError = (code: string, message = 'raw server text', status = 400): ApiClientError =>
  new ApiClientError(code, message, status);

describe('errorMessageFor', () => {
  it('should map a known API error code to its friendly message', () => {
    expect(errorMessageFor(apiError('AUTH_INVALID_CREDENTIALS', 'Invalid credentials', 401))).toBe(
      ERROR_MESSAGES.AUTH_INVALID_CREDENTIALS,
    );
  });

  it('should never show the server text, the code or the status', () => {
    const text = errorMessageFor(apiError('AUTH_INVALID_CREDENTIALS', 'raw server text', 401));
    expect(text).not.toContain('raw server text');
    expect(text).not.toContain('AUTH_INVALID_CREDENTIALS');
    expect(text).not.toContain('401');
  });

  it('should say plainly that a suspended account cannot sign in (#310)', () => {
    expect(errorMessageFor(apiError('ACCOUNT_SUSPENDED', 'This account is suspended.', 403))).toBe(
      'This account is suspended, so it can’t sign in.',
    );
  });

  it('should use the generic message for a code it does not know', () => {
    expect(errorMessageFor(apiError('SOMETHING_NEW'))).toBe(FALLBACK_ERROR_MESSAGE);
  });

  it('should say the network is the problem when the request never reached the server', () => {
    expect(errorMessageFor(new TypeError('fetch failed'))).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('should use the generic message for any other thrown value', () => {
    expect(errorMessageFor(new Error('boom'))).toBe(FALLBACK_ERROR_MESSAGE);
    expect(errorMessageFor('boom')).toBe(FALLBACK_ERROR_MESSAGE);
    expect(errorMessageFor(undefined)).toBe(FALLBACK_ERROR_MESSAGE);
  });

  it('should treat both rate-limit codes the same way', () => {
    expect(ERROR_MESSAGES.RATE_LIMITED).toBe(ERROR_MESSAGES.RATE_LIMIT_EXCEEDED);
  });
});

describe('error message copy (DESIGN_SYSTEM.md section 8)', () => {
  const all = [...Object.values(ERROR_MESSAGES), FALLBACK_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE];

  it('should have a message for each code the sign-in and sign-up forms can receive', () => {
    for (const code of [
      'AUTH_INVALID_CREDENTIALS',
      'USER_EMAIL_EXISTS',
      'EMAIL_NOT_VERIFIED',
      'VALIDATION_ERROR',
      'RATE_LIMIT_EXCEEDED',
      'SERVICE_UNAVAILABLE',
      'INTERNAL_ERROR',
    ]) {
      expect(ERROR_MESSAGES, code).toHaveProperty(code);
    }
  });

  it.each(all)(
    'should be calm and plain, with no code, exclamation mark or "Oops": %s',
    (message) => {
      expect(message).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
      expect(message).not.toContain('!');
      expect(message).not.toMatch(/oops/i);
      expect(message.endsWith('.')).toBe(true);
    },
  );
});
