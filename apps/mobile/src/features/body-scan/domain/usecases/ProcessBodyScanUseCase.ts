import type { BodyMeasurements } from '../entities/BodyMeasurements';
import type { BodyScanRepository } from '../repositories/BodyScanRepository';

export class ProcessBodyScanUseCase {
  constructor(private readonly bodyScanRepository: BodyScanRepository) {}

  async execute(
    userId: string,
    frontPhoto: string,
    sidePhoto: string,
  ): Promise<BodyMeasurements> {
    return this.bodyScanRepository.processScan(userId, frontPhoto, sidePhoto);
  }
}
