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

  it('preserves a nonblank id with surrounding whitespace', () => {
    expect(getTraceId(req('  req-123  '))).toBe('  req-123  ');
  });

  it('falls back to "unknown" for an empty id', () => {
    expect(getTraceId(req(''))).toBe('unknown');
  });

  it('falls back to "unknown" for a whitespace-only id', () => {
    expect(getTraceId(req(' \t\n '))).toBe('unknown');
  });

  it.each([undefined, null])('falls back to "unknown" when id is %s', (id) => {
    expect(getTraceId(req(id))).toBe('unknown');
  });

  it('falls back to "unknown" when no id is present', () => {
    expect(getTraceId(req())).toBe('unknown');
  });
});
