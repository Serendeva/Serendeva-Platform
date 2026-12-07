import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it } from 'vitest';
import { shouldRetryQuery } from './providers';

describe('shouldRetryQuery', () => {
  it('should not retry a 401, which has already been through a renewal', () => {
    expect(shouldRetryQuery(0, new ApiClientError('UNAUTHORIZED', 'Unauthorized', 401))).toBe(
      false,
    );
  });

  it('should retry other failures up to three times', () => {
    const serverError = new ApiClientError('INTERNAL_ERROR', 'Server error', 500);
    expect(shouldRetryQuery(2, serverError)).toBe(true);
    expect(shouldRetryQuery(3, serverError)).toBe(false);
    expect(shouldRetryQuery(0, new TypeError('fetch failed'))).toBe(true);
  });
});
