import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it } from 'vitest';
import { shouldRetry } from './query-policy';

describe('shouldRetry', () => {
  it('never retries a client error, so 4xx states show immediately', () => {
    expect(shouldRetry(0, new ApiClientError('GARMENT_NOT_FOUND', 'x', 404))).toBe(false);
    expect(shouldRetry(0, new ApiClientError('UNAUTHORIZED', 'x', 401))).toBe(false);
    expect(shouldRetry(0, new ApiClientError('RATE_LIMITED', 'x', 429))).toBe(false);
  });

  it('retries a server error or a network failure once', () => {
    expect(shouldRetry(0, new ApiClientError('INTERNAL_ERROR', 'x', 500))).toBe(true);
    expect(shouldRetry(1, new ApiClientError('INTERNAL_ERROR', 'x', 500))).toBe(false);
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetry(1, new TypeError('Failed to fetch'))).toBe(false);
  });
});
