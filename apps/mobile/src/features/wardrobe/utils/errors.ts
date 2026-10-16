import { describeApiError } from '../../../core/api/errors';
import {
  describePhotoError,
  PhotoError,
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

export function describeWardrobeError(err: unknown): string {
  if (err instanceof PhotoError) return describePhotoError(err);
  return describeApiError(err, WARDROBE_ERROR_MESSAGES);
}
