import {
  upsertBodyMetricsSchema,
  type UpsertBodyMetricsInput,
} from '@serendeva/types';
import {
  METRIC_FIELDS,
  type BodyMetrics,
  type MetricField,
  type MetricKey,
} from './BodyMetrics';

/** What the measurement form holds: one text per field, exactly as typed. Empty = not set. */
export type MetricsDraft = Readonly<Record<MetricKey, string>>;

export type MetricErrors = Partial<Record<MetricKey, string>>;

export const EMPTY_DRAFT: MetricsDraft = Object.fromEntries(
  METRIC_FIELDS.map(field => [field.key, '']),
) as MetricsDraft;

export function toDraft(metrics: BodyMetrics | null): MetricsDraft {
  if (metrics === null) return EMPTY_DRAFT;
  return Object.fromEntries(
    METRIC_FIELDS.map(field => {
      const value = metrics[field.key];
      return [field.key, value === null ? '' : String(value)];
    }),
  ) as MetricsDraft;
}

export type ParsedMeasurement =
  | { readonly kind: 'empty' }
  | { readonly kind: 'value'; readonly value: number }
  | { readonly kind: 'invalid' };

/**
 * One typed measurement. Digits with at most one "." or "," as the decimal mark: a phone's
 * decimal keypad types the comma in many regions. Nothing else gets through: `Number('')` is 0
 * and `parseFloat('12abc')` is 12, and neither is a measurement.
 */
export function parseMeasurement(text: string): ParsedMeasurement {
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'empty' };
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return { kind: 'invalid' };
  return { kind: 'value', value: Number(trimmed.replace(',', '.')) };
}

const NOT_A_NUMBER = 'Use numbers only, like 172 or 172.5.';

function outOfRange(field: MetricField): string {
  return `Use a value between ${field.min} and ${field.max} ${field.unit}.`;
}

export interface MetricsPlan {
  /** The body of the `PUT`: only what differs from what is saved, `null` for what was emptied. */
  readonly changes: UpsertBodyMetricsInput;
  readonly errors: MetricErrors;
}

/**
 * What saving this draft would do. Each text is read as a number, compared with what is saved,
 * and the changes are checked against the shared schema, so the form holds the API's own limits.
 */
export function planChanges(
  draft: MetricsDraft,
  saved: BodyMetrics | null,
): MetricsPlan {
  const changes: Partial<Record<MetricKey, number | null>> = {};
  const errors: MetricErrors = {};

  for (const field of METRIC_FIELDS) {
    const parsed = parseMeasurement(draft[field.key]);
    const before = saved?.[field.key] ?? null;
    if (parsed.kind === 'invalid') errors[field.key] = NOT_A_NUMBER;
    else if (parsed.kind === 'empty') {
      if (before !== null) changes[field.key] = null;
    } else if (parsed.value !== before) changes[field.key] = parsed.value;
  }

  if (Object.keys(changes).length > 0) {
    const result = upsertBodyMetricsSchema.safeParse(changes);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = METRIC_FIELDS.find(f => f.key === issue.path[0]);
        if (field) errors[field.key] ??= outOfRange(field);
      }
    }
  }
  return { changes, errors };
}
