import { Directory, File, FileMode, Paths } from 'expo-file-system';
import type { AvatarResponse } from '@serendeva/types';

const FOLDER = 'avatar-models';
const MAX_SCENE_MODELS = 10;

/**
 * Keeps the avatar's 3D model on the device. The API mints a new signed URL on every read, so
 * caching by URL would download the same model each time; the cache key is instead the avatar
 * id plus when it was generated, which changes only when the model does. Older models are
 * deleted when a new one is stored — there is only ever one avatar per user.
 */
export class AvatarModelCache {
  private readonly folder: Directory;
  private generation = 0;
  private sequence = 0;
  private latestKey: string | null = null;
  private readonly pending = new Map<string, Promise<string>>();

  constructor(
    folder = FOLDER,
    private readonly keepLatest = true,
  ) {
    this.folder = new Directory(Paths.cache, folder);
  }

  async fileFor(avatar: AvatarResponse): Promise<string> {
    if (!avatar.meshUrl)
      throw new Error('This avatar has no model to download.');
    return this.fileForModel(this.keyFor(avatar), avatar.meshUrl);
  }

  /** Private model storage shared by avatar and outfit-scene downloads. */
  async fileForModel(key: string, url: string): Promise<string> {
    // Recover temporary files left by an interrupted process, without touching live downloads.
    if (this.pending.size === 0) {
      try {
        if (this.folder.exists)
          for (const entry of this.folder.list())
            if (entry instanceof File && entry.uri.endsWith('.part'))
              discard(entry);
      } catch {
        /* A download below reports unavailable storage to the viewer. */
      }
    }

    this.latestKey = key;
    const target = new File(this.folder, `${key}.glb`);
    if (isCompleteGlb(target)) return target.uri;
    discard(target);
    const existing = this.pending.get(key);
    if (existing) return existing;

    if (!this.folder.exists)
      this.folder.create({ intermediates: true, idempotent: true });
    const request = this.download(url, target, key);
    this.pending.set(key, request);
    try {
      return await request;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }

  private async download(
    url: string,
    target: File,
    key: string,
  ): Promise<string> {
    const generation = this.generation;
    const temporary = new File(this.folder, `${key}-${this.sequence++}.part`);
    const temporaryUri = temporary.uri;
    try {
      await File.downloadFileAsync(url, temporary);
      if (
        generation !== this.generation ||
        (this.keepLatest && this.latestKey !== key)
      )
        throw new Error('Model request is no longer current.');
      if (!isCompleteGlb(temporary))
        throw new Error('Incomplete model download.');
      // Promote only a complete download; a crash never leaves a .glb that looks ready.
      temporary.moveSync(target);
      if (this.keepLatest) this.removeAllExcept(target.uri, false);
      else {
        // Limit private scene storage while leaving concurrent downloads untouched.
        const previous = this.folder
          .list()
          .filter(
            (entry): entry is File =>
              entry instanceof File &&
              entry.uri.endsWith('.glb') &&
              entry.uri !== target.uri,
          );
        for (const file of previous.slice(
          0,
          Math.max(0, previous.length - (MAX_SCENE_MODELS - 1)),
        ))
          discard(file);
      }
      return target.uri;
    } finally {
      // moveSync updates the File URI, so remove only the original temporary path.
      discard(new File(temporaryUri));
    }
  }

  /** Forget every stored model, e.g. after the avatar is deleted. */
  clear(): void {
    this.generation += 1;
    this.latestKey = null;
    this.pending.clear();
    this.removeAllExcept(null);
  }

  private keyFor(avatar: AvatarResponse): string {
    const generatedAt = avatar.processedAt
      ? new Date(avatar.processedAt).getTime()
      : 0;
    return `${avatar.id}-${generatedAt}`.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  private removeAllExcept(keepUri: string | null, includePartial = true): void {
    try {
      if (!this.folder.exists) return;
      for (const entry of this.folder.list()) {
        if (
          entry instanceof File &&
          entry.uri !== keepUri &&
          (includePartial || entry.uri.endsWith('.glb'))
        )
          discard(entry);
      }
    } catch {
      // Cache cleanup must not prevent signing out if native storage is unavailable.
    }
  }
}

function discard(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    /* Best effort on an unavailable cache. */
  }
}

/** GLB 2 header declares the complete file length; reject truncated files left by old clients. */
function isCompleteGlb(file: File): boolean {
  if (!file.exists || file.size < 20) return false;
  try {
    const handle = file.open(FileMode.ReadOnly);
    try {
      const bytes = handle.readBytesSync(12);
      if (bytes.byteLength !== 12) return false;
      const header = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      );
      return (
        header.getUint32(0, true) === 0x46546c67 &&
        header.getUint32(4, true) === 2 &&
        header.getUint32(8, true) === file.size
      );
    } finally {
      handle.close();
    }
  } catch {
    return false;
  }
}

export const avatarModelCache = new AvatarModelCache();
export const tryOnModelCache = new AvatarModelCache('try-on-models', false);
