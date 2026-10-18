import { describe, expect, it } from 'vitest';
import { ConcurrentRequestsException } from '../concurrent-requests.exception';

describe('ConcurrentRequestsException', () => {
  it('is a retryable 503 that is distinct from a quota breach', () => {
    const error = new ConcurrentRequestsException();
    expect(error.getStatus()).toBe(503);
    expect(error.code).toBe('SERVICE_UNAVAILABLE');
    expect(error.message).toMatch(/try again/i);
  });
});
