import { isApiError, describeApiError } from '../../../../core/api/errors';

/** The API answers 429 RATE_LIMIT_EXCEEDED once today's 20 suggestion runs are used. */
export function isDailyLimit(err: unknown): boolean {
  return isApiError(err, 'RATE_LIMIT_EXCEEDED');
}

export function describeOutfitError(err: unknown): string {
  return describeApiError(err, {
    RATE_LIMIT_EXCEEDED:
      'You’ve used today’s outfit suggestions. Come back tomorrow for more.',
    // One run at a time, whatever it is for: today's suggestions, or an event's.
    JOB_ALREADY_ACTIVE:
      'Outfit suggestions are already being made. Try again in a moment.',
    CALENDAR_EVENT_NOT_FOUND: 'That event is no longer there.',
    OUTFIT_NOT_FOUND: 'That outfit is no longer there.',
    GARMENT_NOT_FOUND: 'One of those pieces is no longer in your wardrobe.',
    GARMENT_NOT_READY: 'One of those pieces is still being prepared.',
    OUTFIT_LIMIT_EXCEEDED:
      'You’ve reached the limit of saved outfits. Delete one to save another.',
  });
}
