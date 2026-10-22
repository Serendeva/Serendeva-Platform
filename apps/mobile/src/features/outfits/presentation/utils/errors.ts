import { isApiError, describeApiError } from '../../../../core/api/errors';

/** The API answers 429 RATE_LIMIT_EXCEEDED once today's 20 suggestion runs are used. */
export function isDailyLimit(err: unknown): boolean {
  return isApiError(err, 'RATE_LIMIT_EXCEEDED');
}

export function describeOutfitError(err: unknown): string {
  return describeApiError(err, {
    RATE_LIMIT_EXCEEDED:
      'You’ve used today’s outfit suggestions. Come back tomorrow for more.',
    OUTFIT_NOT_FOUND: 'That outfit is no longer there.',
  });
}
