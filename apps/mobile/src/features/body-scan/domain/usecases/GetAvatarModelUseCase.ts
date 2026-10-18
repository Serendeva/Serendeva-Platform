import { isViewable, type Avatar } from '../entities/Avatar';
import type { AvatarRepository } from '../repositories/AvatarRepository';

/** The local file to load into the 3D viewer, for an avatar that is ready. */
export class GetAvatarModelUseCase {
  constructor(private readonly repository: AvatarRepository) {}

  async execute(avatar: Avatar): Promise<string> {
    if (!isViewable(avatar)) {
      throw new Error('This avatar has no model to show yet.');
    }
    return this.repository.modelFile(avatar);
  }
}
