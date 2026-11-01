import {
  upsertBodyMetricsSchema,
  type UpsertBodyMetricsInput,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';
import { isApiError } from '../../../../core/api/errors';
import type { BodyMetrics } from '../../domain/entities/BodyMetrics';

/** Body measurement endpoints (API_REFERENCE.md §3). Measurements are private: never logged. */
export class BodyMetricsRemoteDataSource {
  async get(signal?: AbortSignal): Promise<BodyMetrics | null> {
    try {
      return await api.get<BodyMetrics>('/users/me/body-metrics', { signal });
    } catch (err) {
      // Nothing saved yet is an ordinary state, not a failure.
      if (isApiError(err, 'BODY_METRICS_NOT_FOUND')) return null;
      throw err;
    }
  }

  save(changes: UpsertBodyMetricsInput): Promise<BodyMetrics> {
    // Validated against the shared schema, so the body is exactly what the API accepts.
    const body = upsertBodyMetricsSchema.parse(changes);
    return api.put<BodyMetrics>('/users/me/body-metrics', body);
  }

  async remove(): Promise<void> {
    await api.delete('/users/me/body-metrics');
  }
}
