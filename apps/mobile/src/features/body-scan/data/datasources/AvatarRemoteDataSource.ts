import { ApiClientError } from '@serendeva/api-client';
import { api } from '../../../../core/api/client';
import type {
  Avatar,
  BodyPhoto,
  BodyPhotos,
} from '../../domain/entities/Avatar';

/** Body photos are ~1 MB each, often sent over mobile data. */
const UPLOAD_TIMEOUT_MS = 90_000;

function filePart(photo: BodyPhoto, name: string): Blob {
  // React Native's FormData streams a local file given as { uri, name, type }.
  return { uri: photo.uri, name, type: photo.mimeType } as unknown as Blob;
}

/** Avatar endpoints (API_DESIGN.md §5). */
export class AvatarRemoteDataSource {
  async get(signal?: AbortSignal): Promise<Avatar | null> {
    try {
      return await api.get<Avatar>('/avatar', { signal });
    } catch (err) {
      // No avatar yet is an ordinary state, not a failure.
      if (err instanceof ApiClientError && err.code === 'AVATAR_NOT_FOUND')
        return null;
      throw err;
    }
  }

  async create(photos: BodyPhotos): Promise<Avatar> {
    const form = new FormData();
    form.append('frontPhoto', filePart(photos.front, 'front.jpg'));
    if (photos.side)
      form.append('sidePhoto', filePart(photos.side, 'side.jpg'));
    return api.post<Avatar>('/avatar', form, { timeoutMs: UPLOAD_TIMEOUT_MS });
  }

  createFromMeasurements(idempotencyKey: string): Promise<Avatar> {
    // With no photos the API builds the avatar from the saved body metrics, and needs no body.
    return api.post<Avatar>('/avatar', undefined, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async remove(): Promise<void> {
    await api.delete('/avatar');
  }
}
