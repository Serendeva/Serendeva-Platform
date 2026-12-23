import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it } from 'vitest';
import { shouldRetryQuery } from './providers';

describe('shouldRetryQuery', () => {
  it('should not retry a 401, which has already been through a renewal', () => {
    expect(shouldRetryQuery(0, new ApiClientError('UNAUTHORIZED', 'Unauthorized', 401))).toBe(
      false,
    );
  });

  it('should not retry an answer that a retry cannot change (4xx), but should retry 408 and 429', () => {
    expect(shouldRetryQuery(0, new ApiClientError('FORBIDDEN', 'Forbidden', 403))).toBe(false);
    expect(shouldRetryQuery(0, new ApiClientError('NOT_FOUND', 'Not found', 404))).toBe(false);
    expect(shouldRetryQuery(0, new ApiClientError('RATE_LIMITED', 'Slow down', 429))).toBe(true);
    expect(shouldRetryQuery(0, new ApiClientError('TIMEOUT', 'Timeout', 408))).toBe(true);
  });

  it('should retry other failures up to three times', () => {
    const serverError = new ApiClientError('INTERNAL_ERROR', 'Server error', 500);
    expect(shouldRetryQuery(2, serverError)).toBe(true);
    expect(shouldRetryQuery(3, serverError)).toBe(false);
    expect(shouldRetryQuery(0, new TypeError('fetch failed'))).toBe(true);
  });
});
