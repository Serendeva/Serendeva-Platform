import { z } from 'zod';
import type { BodyMetricsSource } from './enums';

export { BODY_METRICS_SOURCE } from './enums';
export type { BodyMetricsSource } from './enums';

/** Plausible range per measurement (cm unless noted): the one table every body-metrics writer checks against. */
export const BODY_METRIC_BOUNDS = {
  height: { min: 50, max: 260 },
  weight: { min: 2, max: 400 }, // kg
  chest: { min: 20, max: 250 },
  waist: { min: 20, max: 250 },
  hips: { min: 20, max: 250 },
  shoulderWidth: { min: 10, max: 100 },
  armLength: { min: 20, max: 120 },
  inseam: { min: 20, max: 130 },
  neckCirc: { min: 15, max: 80 },
  footLength: { min: 10, max: 40 },
  footWidth: { min: 4, max: 20 },
} as const;
export type BodyMetricField = keyof typeof BODY_METRIC_BOUNDS;

const bounded = (field: BodyMetricField) =>
  z
    .number()
    .min(BODY_METRIC_BOUNDS[field].min)
    .max(BODY_METRIC_BOUNDS[field].max)
    .nullable()
    .optional();

/** Manual body-metrics upsert (cm unless noted). Omitted = unchanged, null = clear. */
export const upsertBodyMetricsSchema = z
  .object({
    height: bounded('height'),
    weight: bounded('weight'),
    chest: bounded('chest'),
    waist: bounded('waist'),
    hips: bounded('hips'),
    shoulderWidth: bounded('shoulderWidth'),
    armLength: bounded('armLength'),
    inseam: bounded('inseam'),
    neckCirc: bounded('neckCirc'),
    footLength: bounded('footLength'),
    footWidth: bounded('footWidth'),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'at least one measurement is required',
  });
export type UpsertBodyMetricsInput = z.infer<typeof upsertBodyMetricsSchema>;

/**
 * `POST /users/me/body-metrics/detect` text fields (the photos travel as files). `NONE` exists in the
 * worker contract but is not offered here: without a reference object the scale cannot be calibrated.
 */
export const DETECT_REFERENCE_OBJECTS = ['A4_PAPER', 'CREDIT_CARD'] as const;
export const detectBodyMetricsSchema = z
  .object({ referenceObject: z.enum(DETECT_REFERENCE_OBJECTS) })
  .strict();
export type DetectBodyMetricsInput = z.infer<typeof detectBodyMetricsSchema>;

export interface BodyMetricsDetectResponse {
  readonly jobId: string;
  readonly status: 'QUEUED';
  readonly estimatedSeconds: number;
}

export const setBodyDataConsentSchema = z.object({ granted: z.boolean() }).strict();
export type SetBodyDataConsentInput = z.infer<typeof setBodyDataConsentSchema>;

export interface BodyMetricsResponse {
  readonly id: string;
  readonly height: number | null;
  readonly weight: number | null;
  readonly chest: number | null;
  readonly waist: number | null;
  readonly hips: number | null;
  readonly shoulderWidth: number | null;
  readonly armLength: number | null;
  readonly inseam: number | null;
  readonly neckCirc: number | null;
  readonly footLength: number | null;
  readonly footWidth: number | null;
  readonly source: BodyMetricsSource;
  readonly confidence: number | null;
  readonly updatedAt: string;
}

export interface BodyDataConsentResponse {
  readonly bodyDataConsent: boolean;
  readonly grantedAt: string | null;
}
