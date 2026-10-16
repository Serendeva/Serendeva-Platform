import type { Avatar, BodyPhotos } from '../entities/Avatar';
import type { AvatarRepository } from '../repositories/AvatarRepository';

/**
 * Starts avatar generation from body photos. Body photos are consumer-private and transient
 * (DATA_LIFECYCLE.md §1): whatever happens to the upload, the copies on the device are deleted
 * as soon as it settles, so a body photo never outlives the request that needed it.
 */
export class CreateAvatarUseCase {
  constructor(
    private readonly repository: AvatarRepository,
    private readonly discardLocalFile: (uri: string) => void,
  ) {}

  async execute(photos: BodyPhotos): Promise<Avatar> {
    try {
      return await this.repository.create(photos);
    } finally {
      this.discardLocalFile(photos.front.uri);
      if (photos.side) this.discardLocalFile(photos.side.uri);
    }
  }
}
