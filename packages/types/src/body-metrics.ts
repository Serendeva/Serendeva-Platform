import { z } from 'zod';
import type { BodyMetricsSource } from './enums';

export { BODY_METRICS_SOURCE } from './enums';
export type { BodyMetricsSource } from './enums';

const bounded = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();

/** Manual body-metrics upsert (cm unless noted). Omitted = unchanged, null = clear. */
export const upsertBodyMetricsSchema = z
  .object({
    height: bounded(50, 260),
    weight: bounded(2, 400), // kg
    chest: bounded(20, 250),
    waist: bounded(20, 250),
    hips: bounded(20, 250),
    shoulderWidth: bounded(10, 100),
    armLength: bounded(20, 120),
    inseam: bounded(20, 130),
    neckCirc: bounded(15, 80),
    footLength: bounded(10, 40),
    footWidth: bounded(4, 20),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'at least one measurement is required',
  });
export type UpsertBodyMetricsInput = z.infer<typeof upsertBodyMetricsSchema>;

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
