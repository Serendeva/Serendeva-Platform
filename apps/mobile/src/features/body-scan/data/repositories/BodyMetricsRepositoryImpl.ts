import type { UpsertBodyMetricsInput } from '@serendeva/types';
import type { BodyMetrics } from '../../domain/entities/BodyMetrics';
import type { BodyMetricsRepository } from '../../domain/repositories/BodyMetricsRepository';
import { BodyMetricsRemoteDataSource } from '../datasources/BodyMetricsRemoteDataSource';

export class BodyMetricsRepositoryImpl implements BodyMetricsRepository {
  constructor(private readonly remote = new BodyMetricsRemoteDataSource()) {}

  get(signal?: AbortSignal): Promise<BodyMetrics | null> {
    return this.remote.get(signal);
  }

  save(changes: UpsertBodyMetricsInput): Promise<BodyMetrics> {
    return this.remote.save(changes);
  }

  remove(): Promise<void> {
    return this.remote.remove();
  }
}
