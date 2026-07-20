import type { BodyMeasurements } from '../entities/BodyMeasurements';

export interface BodyScanRepository {
  processScan(
    userId: string,
    frontPhoto: string,
    sidePhoto: string,
  ): Promise<BodyMeasurements>;
  getMeasurements(userId: string): Promise<BodyMeasurements | null>;
}
