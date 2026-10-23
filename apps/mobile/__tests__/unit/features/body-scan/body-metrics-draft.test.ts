import { upsertBodyMetricsSchema } from '@serendeva/types';
import {
  fieldLabel,
  METRIC_FIELDS,
  summarize,
  type BodyMetrics,
} from '../../../../src/features/body-scan/domain/entities/BodyMetrics';
import {
  EMPTY_DRAFT,
  parseMeasurement,
  planChanges,
  toDraft,
} from '../../../../src/features/body-scan/domain/entities/BodyMetricsDraft';
import { savedMetrics } from '../../../helpers/backend';

const SAVED: BodyMetrics = savedMetrics();

describe('parseMeasurement', () => {
  it.each([
    ['172', 172],
    ['172.5', 172.5],
    ['172,5', 172.5],
    ['  64 ', 64],
    ['0', 0],
    ['007', 7],
  ])('reads %p as %p', (text, value) => {
    expect(parseMeasurement(text)).toEqual({ kind: 'value', value });
  });

  it.each(['', '   ', '\t'])('reads %p as nothing entered', text => {
    expect(parseMeasurement(text)).toEqual({ kind: 'empty' });
  });

  it.each([
    'abc',
    '12abc',
    '1e3',
    '-5',
    '+5',
    '1,234.5',
    '1.2.3',
    '1,2,3',
    '.5',
    '5.',
    ',',
    '0x10',
    'Infinity',
    '172 cm',
    '١٧٢',
  ])('refuses %p instead of guessing', text => {
    expect(parseMeasurement(text)).toEqual({ kind: 'invalid' });
  });
});

describe('the fields', () => {
  // The form shows these limits in words; the schema is what the API enforces. They must agree.
  it.each(METRIC_FIELDS.map(field => [field.key, field] as const))(
    'give %s the range the API accepts',
    (_key, field) => {
      const accepts = (value: number): boolean =>
        upsertBodyMetricsSchema.safeParse({ [field.key]: value }).success;
      expect(accepts(field.min)).toBe(true);
      expect(accepts(field.max)).toBe(true);
      expect(accepts(field.min - 0.1)).toBe(false);
      expect(accepts(field.max + 0.1)).toBe(false);
    },
  );

  it('cover every field the API takes, once', () => {
    const accepted = Object.keys(upsertBodyMetricsSchema.innerType().shape);
    expect(METRIC_FIELDS.map(field => field.key).sort()).toEqual(
      accepted.sort(),
    );
  });

  it('name each field with its unit', () => {
    expect(METRIC_FIELDS.map(fieldLabel).slice(0, 2)).toEqual([
      'Height (cm)',
      'Weight (kg)',
    ]);
  });
});

describe('toDraft', () => {
  it('shows what is saved as the text a person would type, and nothing else', () => {
    expect(toDraft(SAVED)).toMatchObject({
      height: '172',
      weight: '64.5',
      inseam: '78',
      chest: '',
    });
    expect(toDraft(null)).toEqual(EMPTY_DRAFT);
  });
});

describe('planChanges', () => {
  it('has nothing to do for an untouched form', () => {
    expect(planChanges(toDraft(SAVED), SAVED)).toEqual({
      changes: {},
      errors: {},
    });
    expect(planChanges(EMPTY_DRAFT, null)).toEqual({ changes: {}, errors: {} });
  });

  it('puts only differences in the changes: new values, edits, and null for what was emptied', () => {
    const draft = {
      ...toDraft(SAVED),
      waist: '70,5',
      height: '173',
      weight: '',
    };

    expect(planChanges(draft, SAVED)).toEqual({
      changes: { waist: 70.5, height: 173, weight: null },
      errors: {},
    });
  });

  it('does not send null for something that was never set', () => {
    expect(
      planChanges({ ...toDraft(SAVED), chest: '  ' }, SAVED).changes,
    ).toEqual({});
  });

  it('flags text that is not a number, and leaves it out of the changes', () => {
    const plan = planChanges(
      { ...EMPTY_DRAFT, height: '1e3', waist: '70' },
      null,
    );

    expect(plan.errors).toEqual({
      height: 'Use numbers only, like 172 or 172.5.',
    });
    expect(plan.changes).toEqual({ waist: 70 });
  });

  it('flags values outside the range, saying the range', () => {
    const plan = planChanges(
      { ...EMPTY_DRAFT, height: '49.9', weight: '401', footWidth: '21' },
      null,
    );

    expect(plan.errors).toEqual({
      height: 'Use a value between 50 and 260 cm.',
      weight: 'Use a value between 2 and 400 kg.',
      footWidth: 'Use a value between 4 and 20 cm.',
    });
  });

  it('judges only what changed: a saved value is never re-checked', () => {
    // Legacy data outside today's range stays as it is until the person edits it.
    const odd: BodyMetrics = { ...SAVED, height: 30 };

    expect(planChanges(toDraft(odd), odd).errors).toEqual({});
  });
});

describe('summarize', () => {
  it('lists the set values in field order, with units', () => {
    expect(summarize(SAVED)).toBe(
      'Height 172 cm · Weight 64.5 kg · Inseam 78 cm',
    );
  });

  it('is empty when nothing is set', () => {
    expect(
      summarize({ ...SAVED, height: null, weight: null, inseam: null }),
    ).toBe('');
  });
});
