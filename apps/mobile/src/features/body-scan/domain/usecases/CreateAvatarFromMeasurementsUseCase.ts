import type { Avatar } from '../entities/Avatar';
import type { AvatarRepository } from '../repositories/AvatarRepository';

export class CreateAvatarFromMeasurementsUseCase {
  constructor(private readonly repository: AvatarRepository) {}

  execute(idempotencyKey: string): Promise<Avatar> {
    return this.repository.createFromMeasurements(idempotencyKey);
  }
}
