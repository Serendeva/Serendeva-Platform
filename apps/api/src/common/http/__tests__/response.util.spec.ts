import { describe, expect, it } from 'vitest';
import { failure, paginated, success } from '../response.util';

describe('response.util', () => {
  it('should wrap data in a success envelope when no meta is given', () => {
    expect(success({ id: '1' })).toEqual({ success: true, data: { id: '1' } });
  });

  it('should attach pagination meta when paginated', () => {
    const meta = { page: 1, pageSize: 20, total: 3, totalPages: 1 };
    expect(paginated([{ id: '1' }], meta)).toEqual({
      success: true,
      data: [{ id: '1' }],
      meta: { pagination: meta },
    });
  });

  it('should shape an error envelope with code, message and path', () => {
    const res = failure('NOT_FOUND', 'nope', '/api/v1/x');
    expect(res.success).toBe(false);
    expect(res.error.code).toBe('NOT_FOUND');
    expect(res.error.path).toBe('/api/v1/x');
    expect(typeof res.error.timestamp).toBe('string');
  });
});
