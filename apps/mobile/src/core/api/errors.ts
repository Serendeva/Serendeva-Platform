import { ApiClientError } from '@serendeva/api-client';
import { CLIENT_ERROR_CODES } from './client';

export function isApiError(err: unknown, code?: string): err is ApiClientError {
  return (
    err instanceof ApiClientError && (code === undefined || err.code === code)
  );
}

/**
 * A sentence a person can act on, for any failed request. `overrides` lets a feature word
 * the server codes it knows about (e.g. AUTH_INVALID_CREDENTIALS); everything else falls
 * back to wording by category, never to a raw server message or code.
 */
export function describeApiError(
  err: unknown,
  overrides: Readonly<Record<string, string>> = {},
): string {
  if (!(err instanceof ApiClientError))
    return 'Something went wrong. Please try again.';

  const override = overrides[err.code];
  if (override) return override;

  if (err.code === CLIENT_ERROR_CODES.NETWORK) {
    return "Can't reach Séréndeva. Check your connection and try again.";
  }
  if (err.code === CLIENT_ERROR_CODES.TIMEOUT) {
    return 'That took too long. Check your connection and try again.';
  }
  if (err.status === 429)
    return 'Too many attempts. Please wait a minute and try again.';
  if (err.status === 400)
    return 'Some details look invalid. Please check them and try again.';
  if (err.status >= 500)
    return 'Séréndeva is having trouble right now. Please try again shortly.';
  return 'Something went wrong. Please try again.';
}
