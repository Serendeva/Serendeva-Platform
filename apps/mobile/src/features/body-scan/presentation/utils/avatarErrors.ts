import { describeApiError } from '../../../../core/api/errors';
import {
  describePhotoError,
  PhotoError,
} from '../../../../core/capabilities/images/photoCapture';

/** Wording for the avatar and upload error codes in API_DESIGN.md §12b. */
const AVATAR_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AVATAR_NOT_READY:
    'Your avatar is already being made. Wait for it to finish, then try again.',
  AVATAR_NOT_FOUND: 'You don’t have an avatar yet.',
  JOB_ALREADY_ACTIVE:
    'Your avatar is already being made. Wait for it to finish, then try again.',
  CONSENT_REQUIRED:
    'Allow the use of your body data to make an avatar, then take your photos again.',
  // The photo screen asks for a height before it lets the photos go, so this is a safety net (for example a
  // value the server finds out of range): say what to do, not "something went wrong".
  AVATAR_HEIGHT_REQUIRED:
    'Check your height (in centimetres), then take your photos again.',
  FILE_TOO_LARGE: 'That photo is too large. Try another one.',
  FILE_INVALID_TYPE:
    'That photo could not be used. Try a clearer, full-length picture.',
};

export function describeAvatarError(err: unknown): string {
  if (err instanceof PhotoError) return describePhotoError(err);
  return describeApiError(err, AVATAR_ERROR_MESSAGES);
}

/** The same codes, worded for making an avatar from saved measurements rather than photos. */
const MEASUREMENT_AVATAR_MESSAGES: Readonly<Record<string, string>> = {
  ...AVATAR_ERROR_MESSAGES,
  CONSENT_REQUIRED: 'Allow the use of your body data to make an avatar.',
  AVATAR_HEIGHT_REQUIRED:
    'Add your height under Body measurements first, then make your avatar.',
  // With no photos, the one thing the API can refuse as invalid is that nothing is saved.
  VALIDATION_ERROR: 'Save your measurements first, then make your avatar.',
  IDEMPOTENCY_IN_PROGRESS:
    'That request is still being sent. Wait a few seconds and try again.',
};

export function describeMeasurementAvatarError(err: unknown): string {
  return describeApiError(err, MEASUREMENT_AVATAR_MESSAGES);
}
