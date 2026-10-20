import { describe, expect, it } from 'vitest';
import { hasErrorCode } from '../../exceptions/has-error-code.interface';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from '../idempotency.exceptions';

describe('idempotency exceptions', () => {
  it('conflict is a 409 carrying IDEMPOTENCY_CONFLICT', () => {
    const e = new IdempotencyConflictException();
    expect(e.getStatus()).toBe(409);
    expect(hasErrorCode(e) && e.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('in-progress is a 409 carrying IDEMPOTENCY_IN_PROGRESS', () => {
    const e = new IdempotencyInProgressException();
    expect(e.getStatus()).toBe(409);
    expect(hasErrorCode(e) && e.code).toBe('IDEMPOTENCY_IN_PROGRESS');
  });
});
