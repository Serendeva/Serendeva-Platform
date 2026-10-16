import { describeApiError } from '../../../core/api/errors';
import {
  PhotoError,
  type PhotoErrorReason,
} from '../../../core/capabilities/images/photoCapture';

/** Wording for the wardrobe error codes in API_DESIGN.md §12b. */
const WARDROBE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  GARMENT_NOT_FOUND: 'This item is no longer in your wardrobe.',
  GARMENT_LIMIT_EXCEEDED:
    'Your wardrobe is full (500 items). Remove something to make room.',
  JOB_QUEUE_LIMIT:
    'A few photos are still being analysed. Wait for one to finish, then try again.',
  FILE_TOO_LARGE: 'That photo is too large. Try another one.',
  FILE_INVALID_TYPE:
    'That photo could not be used. Try a clearer picture, taken straight on.',
};

const PHOTO_ERROR_MESSAGES: Readonly<Record<PhotoErrorReason, string>> = {
  permission_denied:
    'Séréndeva needs camera access to take a photo. You can allow it in Settings.',
  too_small:
    'That photo is too small. Use one at least 300 pixels on each side.',
  unsupported_shape:
    'That photo is too long and thin. Try a regular photo instead.',
  unreadable: 'That photo could not be opened. Try another one.',
};

export function describeWardrobeError(err: unknown): string {
  if (err instanceof PhotoError) return PHOTO_ERROR_MESSAGES[err.reason];
  return describeApiError(err, WARDROBE_ERROR_MESSAGES);
}
