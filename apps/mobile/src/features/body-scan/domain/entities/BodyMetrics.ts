import type { BodyMetricsResponse } from '@serendeva/types';

/** The person's saved measurements as the API returns them (cm, and kg for weight). */
export type BodyMetrics = BodyMetricsResponse;

export type MetricKey =
  | 'height'
  | 'weight'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'shoulderWidth'
  | 'armLength'
  | 'inseam'
  | 'neckCirc'
  | 'footLength'
  | 'footWidth';

export interface MetricField {
  readonly key: MetricKey;
  readonly label: string;
  readonly unit: 'cm' | 'kg';
  /** The range the API accepts (`upsertBodyMetricsSchema`); a test keeps these in step with it. */
  readonly min: number;
  readonly max: number;
  /** `primary` ones are always shown; `more` ones sit under "More measurements". */
  readonly group: 'primary' | 'more';
}

const field = (
  key: MetricKey,
  label: string,
  unit: MetricField['unit'],
  min: number,
  max: number,
  group: MetricField['group'],
): MetricField => ({ key, label, unit, min, max, group });

export const METRIC_FIELDS: readonly MetricField[] = [
  field('height', 'Height', 'cm', 50, 260, 'primary'),
  field('weight', 'Weight', 'kg', 2, 400, 'primary'),
  field('chest', 'Chest', 'cm', 20, 250, 'primary'),
  field('waist', 'Waist', 'cm', 20, 250, 'primary'),
  field('hips', 'Hips', 'cm', 20, 250, 'primary'),
  field('shoulderWidth', 'Shoulder width', 'cm', 10, 100, 'more'),
  field('armLength', 'Arm length', 'cm', 20, 120, 'more'),
  field('inseam', 'Inseam', 'cm', 20, 130, 'more'),
  field('neckCirc', 'Neck circumference', 'cm', 15, 80, 'more'),
  field('footLength', 'Foot length', 'cm', 10, 40, 'more'),
  field('footWidth', 'Foot width', 'cm', 4, 20, 'more'),
];

/** "Height (cm)": the field's name with its unit, which is also its accessible name. */
export function fieldLabel(field: MetricField): string {
  return `${field.label} (${field.unit})`;
}

/** The saved values as one line, e.g. "Height 172 cm · Weight 64.5 kg"; empty when none is set. */
export function summarize(metrics: BodyMetrics): string {
  return METRIC_FIELDS.flatMap(field => {
    const value = metrics[field.key];
    return value === null ? [] : [`${field.label} ${value} ${field.unit}`];
  }).join(' · ');
}
