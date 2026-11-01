import type { AvatarRepository } from '../repositories/AvatarRepository';

export class DeleteAvatarUseCase {
  constructor(private readonly repository: AvatarRepository) {}

  execute(): Promise<void> {
    return this.repository.remove();
  }
}
