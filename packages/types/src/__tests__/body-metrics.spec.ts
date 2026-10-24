import { describe, expect, it } from 'vitest';
import {
  BODY_METRIC_BOUNDS,
  BODY_METRICS_SOURCE,
  detectBodyMetricsSchema,
  setBodyDataConsentSchema,
  upsertBodyMetricsSchema,
  type BodyMetricField,
} from '../body-metrics';

describe('upsertBodyMetricsSchema', () => {
  it('accepts a single valid field', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: 175.5 }).success).toBe(true);
  });

  it('rejects an empty body', () => {
    expect(upsertBodyMetricsSchema.safeParse({}).success).toBe(false);
  });

  it('rejects values below the lower bound', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: 10 }).success).toBe(false);
  });

  it('rejects values above the upper bound', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: 300 }).success).toBe(false);
  });

  it('rejects numeric strings (no coercion)', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: '175' }).success).toBe(false);
  });

  it('accepts null to clear a field', () => {
    expect(upsertBodyMetricsSchema.safeParse({ waist: null }).success).toBe(true);
  });

  it('rejects a client-supplied source', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: 175, source: 'scan' }).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(upsertBodyMetricsSchema.safeParse({ height: 175, shoeSize: 42 }).success).toBe(false);
  });
});

describe('setBodyDataConsentSchema', () => {
  it('accepts a boolean', () => {
    expect(setBodyDataConsentSchema.safeParse({ granted: true }).success).toBe(true);
  });

  it('rejects a non-boolean', () => {
    expect(setBodyDataConsentSchema.safeParse({ granted: 'yes' }).success).toBe(false);
  });
});

describe('BODY_METRICS_SOURCE', () => {
  it('has the three documented values', () => {
    expect(Object.values(BODY_METRICS_SOURCE).sort()).toEqual(['manual', 'photo', 'scan']);
  });
});

describe('BODY_METRIC_BOUNDS', () => {
  const fields = Object.keys(BODY_METRIC_BOUNDS) as BodyMetricField[];

  it.each(fields)('is the range the manual upsert enforces for %s', (field) => {
    const { min, max } = BODY_METRIC_BOUNDS[field];
    const parse = (value: number) => upsertBodyMetricsSchema.safeParse({ [field]: value }).success;
    expect(parse(min)).toBe(true);
    expect(parse(max)).toBe(true);
    expect(parse(min - 0.1)).toBe(false);
    expect(parse(max + 0.1)).toBe(false);
  });
});

describe('detectBodyMetricsSchema', () => {
  it.each(['A4_PAPER', 'CREDIT_CARD'])('accepts the reference object %s', (referenceObject) => {
    expect(detectBodyMetricsSchema.safeParse({ referenceObject }).success).toBe(true);
  });

  it.each([
    ['a missing reference object', {}],
    ['NONE (the worker allows it, this route needs a scale)', { referenceObject: 'NONE' }],
    ['an unknown reference object', { referenceObject: 'COIN' }],
    ['a lower-case value', { referenceObject: 'a4_paper' }],
    ['an unknown field', { referenceObject: 'A4_PAPER', userId: 'u2' }],
  ])('rejects %s', (_label, body) => {
    expect(detectBodyMetricsSchema.safeParse(body).success).toBe(false);
  });
});
