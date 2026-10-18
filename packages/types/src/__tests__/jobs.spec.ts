import { describe, expect, it } from 'vitest';
import { JOB_TYPES } from '../contracts';
import { JOB_STATUS_FILTER, jobListQuerySchema } from '../jobs';

describe('jobListQuerySchema', () => {
  it('applies pagination defaults and no filters', () => {
    expect(jobListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('coerces query-string numbers', () => {
    expect(jobListQuerySchema.parse({ page: '2', pageSize: '50' })).toMatchObject({
      page: 2,
      pageSize: 50,
    });
  });

  it.each(JOB_STATUS_FILTER)('accepts status=%s', (status) => {
    expect(jobListQuerySchema.parse({ status }).status).toBe(status);
  });

  it.each(Object.values(JOB_TYPES))('accepts type=%s', (type) => {
    expect(jobListQuerySchema.parse({ type }).type).toBe(type);
  });

  it.each([
    ['pageSize above the cap', { pageSize: '101' }],
    ['page zero', { page: '0' }],
    ['a negative page', { page: '-1' }],
    ['a non-numeric page', { page: 'abc' }],
    ['an unknown status', { status: 'DONE' }],
    ['a lowercase status other than active', { status: 'completed' }],
    ['an unknown job type', { type: 'garment:explode' }],
    ['unknown keys (e.g. a client-chosen userId)', { userId: 'someone_else' }],
  ])('rejects %s', (_label, query) => {
    expect(jobListQuerySchema.safeParse(query).success).toBe(false);
  });
});
