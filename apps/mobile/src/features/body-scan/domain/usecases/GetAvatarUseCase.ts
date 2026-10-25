import type { Avatar } from '../entities/Avatar';
import type { AvatarRepository } from '../repositories/AvatarRepository';

export class GetAvatarUseCase {
  constructor(private readonly repository: AvatarRepository) {}

  execute(signal?: AbortSignal): Promise<Avatar | null> {
    return this.repository.get(signal);
  }
}
