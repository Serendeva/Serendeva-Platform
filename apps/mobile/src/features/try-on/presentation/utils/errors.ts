import { describeApiError } from '../../../../core/api/errors';

/** Shown instead of the Try on button while the server has try-on switched off (`TRY_ON_UNAVAILABLE`). */
export const TRY_ON_UNAVAILABLE_MESSAGE =
  'Try-on pictures are not available yet.';

/** Wording for the try-on error codes in API_REFERENCE.md §5 and §7. */
const TRY_ON_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AVATAR_NOT_FOUND: 'Create your avatar first, then try the outfit on.',
  AVATAR_NOT_READY:
    'Your avatar isn’t ready yet. Try again when it has finished.',
  OUTFIT_NOT_FOUND: 'That outfit is no longer there.',
  OUTFIT_NOT_READY:
    'None of this outfit’s pieces are ready to show yet. Try again in a moment.',
  JOB_ALREADY_ACTIVE: 'This outfit is already being put on your avatar.',
  JOB_QUEUE_LIMIT:
    'Three outfits are already being put on your avatar. Wait for one to finish.',
  SERVICE_UNAVAILABLE: 'This is busy right now. Try again in a moment.',
  TRY_ON_UNAVAILABLE: TRY_ON_UNAVAILABLE_MESSAGE,
};

export function describeTryOnError(err: unknown): string {
  return describeApiError(err, TRY_ON_ERROR_MESSAGES);
}
