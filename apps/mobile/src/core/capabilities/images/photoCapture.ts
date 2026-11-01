import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Upload limits the API enforces on every photo (apps/api storage `image-sanitizer.ts`):
 * JPEG/PNG/WebP only, 300-8192 px per side, at most 10 MB.
 */
const MIN_SIDE_PX = 300;
const MAX_SIDE_PX = 8192;
/** Plenty for garment recognition, and keeps uploads around a megabyte on mobile data. */
const TARGET_LONG_EDGE_PX = 2048;
const JPEG_QUALITY = 0.8;

export type PhotoSource = 'camera' | 'library';

/** A photo ready to upload: always a JPEG within the API's size limits. */
export interface PreparedPhoto {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: 'image/jpeg';
  readonly fileName: string;
}

export type PhotoErrorReason =
  'permission_denied' | 'too_small' | 'unsupported_shape' | 'unreadable';

export class PhotoError extends Error {
  constructor(readonly reason: PhotoErrorReason) {
    super(`Photo could not be used: ${reason}`);
    this.name = 'PhotoError';
  }
}

const PHOTO_ERROR_MESSAGES: Readonly<Record<PhotoErrorReason, string>> = {
  permission_denied:
    'Séréndeva needs camera access to take a photo. You can allow it in Settings.',
  too_small:
    'That photo is too small. Use one at least 300 pixels on each side.',
  unsupported_shape:
    'That photo is too long and thin. Try a regular photo instead.',
  unreadable: 'That photo could not be opened. Try another one.',
};

/** What to tell the person when a photo cannot be used. */
export function describePhotoError(err: PhotoError): string {
  return PHOTO_ERROR_MESSAGES[err.reason];
}

/**
 * Factor to scale a photo by so it fits the API's limits: shrink the long edge to the target,
 * but never so far that the short edge drops under the minimum, and never enlarge.
 */
export function scaleFor(width: number, height: number): number {
  const longSide = Math.max(width, height);
  const shortSide = Math.min(width, height);
  if (shortSide < MIN_SIDE_PX) throw new PhotoError('too_small');

  const scale = Math.max(
    Math.min(1, TARGET_LONG_EDGE_PX / longSide),
    MIN_SIDE_PX / shortSide,
  );
  // An extreme panorama cannot satisfy both limits at once.
  if (Math.round(longSide * scale) > MAX_SIDE_PX) {
    throw new PhotoError('unsupported_shape');
  }
  return scale;
}

/**
 * Deletes a local file the app made (picker copy, re-encoded photo). Only ever touches the
 * app's own cache directory — never a photo in the person's library — and never throws:
 * a file that cannot be removed is left for the OS to clear with the rest of the cache.
 */
export function discardLocalFile(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Best effort; see above.
  }
}

async function ensureCameraPermission(): Promise<void> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) return;
  const requested = current.canAskAgain
    ? await ImagePicker.requestCameraPermissionsAsync()
    : current;
  if (!requested.granted) throw new PhotoError('permission_denied');
}

/**
 * Lets the person take or choose a photo, then re-encodes it as a JPEG of upload size.
 * Re-encoding is not optional: iPhones save HEIC, which the API rejects, and full-resolution
 * photos are slow to send. Resolves null if the person cancels.
 *
 * The library needs no permission prompt: the system picker only hands over what is chosen.
 */
export async function pickPhoto(
  source: PhotoSource,
): Promise<PreparedPhoto | null> {
  if (source === 'camera') await ensureCameraPermission();

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1, // compressed once, below — not twice
    exif: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  try {
    const scale = scaleFor(asset.width, asset.height);
    const context = ImageManipulator.manipulate(asset.uri);
    if (scale !== 1) {
      context.resize({
        width: Math.round(asset.width * scale),
        height: Math.round(asset.height * scale),
      });
    }
    const image = await context.renderAsync();
    const saved = await image.saveAsync({
      format: SaveFormat.JPEG,
      compress: JPEG_QUALITY,
    });
    return {
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      mimeType: 'image/jpeg',
      fileName: 'garment.jpg',
    };
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError('unreadable');
  } finally {
    // The picker copy is transient even when dimensions or re-encoding are rejected.
    discardLocalFile(asset.uri);
  }
}
