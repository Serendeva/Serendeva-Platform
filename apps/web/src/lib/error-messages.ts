/**
 * The one place an API error becomes words a person reads (AGENTS/DESIGN_SYSTEM.md §8): calm,
 * specific, no code, no HTTP status, no server text. Unknown codes get the generic message.
 */
import { ApiClientError } from '@serendeva/api-client';

export const FALLBACK_ERROR_MESSAGE = 'Something went wrong on our side. Please try again.';

export const NETWORK_ERROR_MESSAGE =
  "We couldn't reach Séréndeva. Check your connection and try again.";

const RATE_LIMIT_MESSAGE = 'Too many attempts. Please wait a moment and try again.';

/** Keyed by the API's `error.code` (docs/API_REFERENCE.md). Add a code here when a screen can receive it. */
export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_INVALID_CREDENTIALS: "That email and password don't match. Check them and try again.",
  ACCOUNT_SUSPENDED: 'This account is suspended, so it can’t sign in.',
  AUTH_REFRESH_TOKEN_INVALID: 'Your session has ended. Please sign in again.',
  USER_EMAIL_EXISTS: 'An account with that email already exists. Try signing in instead.',
  PASSWORD_TOO_COMMON: 'That password is too easy to guess. Choose a different one.',
  EMAIL_NOT_VERIFIED: 'Please verify your email first. We sent you a link.',
  VALIDATION_ERROR: "Some details aren't right. Check them and try again.",
  RATE_LIMIT_EXCEEDED: RATE_LIMIT_MESSAGE,
  RATE_LIMITED: RATE_LIMIT_MESSAGE,
  FILE_TOO_LARGE: 'That file is too large. Try a smaller one.',
  FILE_INVALID_TYPE: "That file type isn't supported. Use a JPG or PNG photo.",
  VENDOR_INACTIVE: 'This vendor account is deactivated. Contact Séréndeva support.',
  VENDOR_NOT_FOUND: 'No vendor account is linked to this sign-in.',
  CATALOG_ITEM_NOT_FOUND: 'This item no longer exists. It may have been deleted elsewhere.',
  CATALOG_ITEM_CHANGED:
    'This item was changed elsewhere while you were editing. Reload it, then make your change again.',
  FORBIDDEN: "You don't have permission to do that.",
  SERVICE_UNAVAILABLE: 'Séréndeva is busy right now. Please try again in a moment.',
  INTERNAL_ERROR: FALLBACK_ERROR_MESSAGE,
};

/** A request that never got an answer fails in `fetch` with a `TypeError`. */
function isNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError;
}

export function errorMessageFor(error: unknown): string {
  if (error instanceof ApiClientError) return ERROR_MESSAGES[error.code] ?? FALLBACK_ERROR_MESSAGE;
  if (isNetworkFailure(error)) return NETWORK_ERROR_MESSAGE;
  return FALLBACK_ERROR_MESSAGE;
}
