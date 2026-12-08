import { describe, expect, it } from 'vitest';
import { MAX_PAGE, paginationQuerySchema } from '../api';

describe('paginationQuerySchema', () => {
  it('should default to the first page of 20', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('should accept the last allowed page', () => {
    expect(paginationQuerySchema.parse({ page: String(MAX_PAGE) }).page).toBe(MAX_PAGE);
  });

  // `pnpm qa:api-fuzz` sent page=9223372036854775808; the database refused the offset and the API answered 500.
  it.each([MAX_PAGE + 1, 2 ** 31, 9223372036854775808, 1e30, Infinity])(
    'should reject page %s instead of passing it to the database',
    (page) => {
      expect(paginationQuerySchema.safeParse({ page }).success).toBe(false);
    },
  );

  it.each([0, -1, 1.5, 'abc'])('should still reject page %s', (page) => {
    expect(paginationQuerySchema.safeParse({ page }).success).toBe(false);
  });
});
