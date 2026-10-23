import type { Avatar, BodyPhotos } from '../entities/Avatar';

export interface AvatarRepository {
  /** The current avatar, or null if the user has none. */
  get(signal?: AbortSignal): Promise<Avatar | null>;
  /** Uploads body photos and starts generation; resolves with the avatar in GENERATING. */
  create(photos: BodyPhotos): Promise<Avatar>;
  /**
   * Starts generation from the measurements the person has saved: no photos, no body. The key
   * makes a retry of the same attempt return the first answer instead of starting another.
   */
  createFromMeasurements(idempotencyKey: string): Promise<Avatar>;
  remove(): Promise<void>;
  /** A local file:// URI of the avatar's 3D model, downloaded once per generated model. */
  modelFile(avatar: Avatar): Promise<string>;
}
