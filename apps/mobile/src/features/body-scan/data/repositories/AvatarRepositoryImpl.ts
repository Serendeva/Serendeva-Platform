import type { Avatar, BodyPhotos } from '../../domain/entities/Avatar';
import type { AvatarRepository } from '../../domain/repositories/AvatarRepository';
import { avatarModelCache } from '../../../../core/capabilities/models/avatarModelCache';
import { AvatarRemoteDataSource } from '../datasources/AvatarRemoteDataSource';

export class AvatarRepositoryImpl implements AvatarRepository {
  constructor(
    private readonly remote = new AvatarRemoteDataSource(),
    private readonly models = avatarModelCache,
  ) {}

  get(signal?: AbortSignal): Promise<Avatar | null> {
    return this.remote.get(signal);
  }

  create(photos: BodyPhotos): Promise<Avatar> {
    return this.remote.create(photos);
  }

  createFromMeasurements(idempotencyKey: string): Promise<Avatar> {
    return this.remote.createFromMeasurements(idempotencyKey);
  }

  async remove(): Promise<void> {
    await this.remote.remove();
    this.models.clear();
  }

  modelFile(avatar: Avatar): Promise<string> {
    return this.models.fileFor(avatar);
  }
}
