import type { BodyMeasurements } from '../../domain/entities/BodyMeasurements';
import type { BodyScanRepository } from '../../domain/repositories/BodyScanRepository';

export class BodyScanRepositoryImpl implements BodyScanRepository {
  async processScan(
    _userId: string,
    _frontPhoto: string,
    _sidePhoto: string,
  ): Promise<BodyMeasurements> {
    return {};
  }

  async getMeasurements(_userId: string): Promise<BodyMeasurements | null> {
    return null;
  }
}
