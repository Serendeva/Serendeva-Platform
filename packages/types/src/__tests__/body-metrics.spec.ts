import { describe, expect, it } from 'vitest';
import {
  BODY_METRICS_SOURCE,
  setBodyDataConsentSchema,
  upsertBodyMetricsSchema,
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
