import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { getTraceId } from '../trace-id.util';

const req = (id?: unknown): Request => ({ id }) as unknown as Request;

describe('getTraceId', () => {
  it('returns the request id set by the HTTP logger', () => {
    expect(getTraceId(req('req-123'))).toBe('req-123');
  });

  it('stringifies a numeric request id', () => {
    expect(getTraceId(req(42))).toBe('42');
  });

  it('falls back to "unknown" when no id is present', () => {
    expect(getTraceId(req())).toBe('unknown');
  });
});
