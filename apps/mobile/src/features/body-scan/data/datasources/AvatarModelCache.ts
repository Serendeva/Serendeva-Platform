import { Directory, File, Paths } from 'expo-file-system';
import type { Avatar } from '../../domain/entities/Avatar';

const FOLDER = 'avatar-models';

/**
 * Keeps the avatar's 3D model on the device. The API mints a new signed URL on every read, so
 * caching by URL would download the same model each time; the cache key is instead the avatar
 * id plus when it was generated, which changes only when the model does. Older models are
 * deleted when a new one is stored — there is only ever one avatar per user.
 */
export class AvatarModelCache {
  private cachedFolder: Directory | null = null;

  /** Created on first use, not at import: the file system is not available in the browser preview. */
  private get folder(): Directory {
    this.cachedFolder ??= new Directory(Paths.cache, FOLDER);
    return this.cachedFolder;
  }

  async fileFor(avatar: Avatar): Promise<string> {
    if (!avatar.meshUrl)
      throw new Error('This avatar has no model to download.');

    const target = new File(this.folder, `${this.keyFor(avatar)}.glb`);
    if (target.exists) return target.uri;

    if (!this.folder.exists)
      this.folder.create({ intermediates: true, idempotent: true });
    const downloaded = await File.downloadFileAsync(avatar.meshUrl, target);
    this.removeAllExcept(downloaded.uri);
    return downloaded.uri;
  }

  /** Forget every stored model, e.g. after the avatar is deleted. */
  clear(): void {
    this.removeAllExcept(null);
  }

  private keyFor(avatar: Avatar): string {
    const generatedAt = avatar.processedAt
      ? new Date(avatar.processedAt).getTime()
      : 0;
    return `${avatar.id}-${generatedAt}`.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  private removeAllExcept(keepUri: string | null): void {
    if (!this.folder.exists) return;
    for (const entry of this.folder.list()) {
      if (entry instanceof File && entry.uri !== keepUri) {
        try {
          entry.delete();
        } catch {
          // Left for the OS to clear with the rest of the cache.
        }
      }
    }
  }
}
