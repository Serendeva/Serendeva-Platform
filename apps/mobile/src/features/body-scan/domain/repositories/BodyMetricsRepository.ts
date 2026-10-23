import type { UpsertBodyMetricsInput } from '@serendeva/types';
import type { BodyMetrics } from '../entities/BodyMetrics';

export interface BodyMetricsRepository {
  /** The saved measurements, or null if the person has none. */
  get(signal?: AbortSignal): Promise<BodyMetrics | null>;
  /** Writes only the fields given; a `null` clears one. Needs body-data consent. */
  save(changes: UpsertBodyMetricsInput): Promise<BodyMetrics>;
  /** Erases the measurements. Needs no consent, and is harmless when there are none. */
  remove(): Promise<void>;
}
