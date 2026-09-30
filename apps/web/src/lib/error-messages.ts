import { ApiClientError } from '@serendeva/api-client';

// One place that turns failures into user-safe copy (AGENTS/DESIGN_SYSTEM.md §8): never a code, status or stack.

export type ErrorKind =
  'offline' | 'unreachable' | 'unauthorized' | 'notFound' | 'server' | 'client';

/** `paused` is the React Query fetch state; `online` is `navigator.onLine`, read by the caller (not during render). */
export interface ErrorContext {
  readonly paused: boolean;
  readonly online: boolean;
}

const GENERIC_MESSAGE = 'Something went wrong on our side. Please try again.';
const SESSION_ENDED_MESSAGE = 'Your session has ended. Please sign in again.';
const RATE_LIMITED_MESSAGE = 'Too many attempts. Please wait a moment and try again.';

const KIND_MESSAGES: Readonly<Record<ErrorKind, string>> = {
  offline: "You're offline. We'll update this when you're back online.",
  unreachable: "We can't reach Séréndeva right now. Please try again.",
  unauthorized: SESSION_ENDED_MESSAGE,
  notFound: "We can't find what you were looking for.",
  server: GENERIC_MESSAGE,
  client: GENERIC_MESSAGE,
};

// A Map, not an object: an unknown code such as "constructor" must not resolve to a prototype member.
const CODE_MESSAGES: ReadonlyMap<string, string> = new Map([
  ['AUTH_INVALID_CREDENTIALS', "That email and password don't match. Please try again."],
  ['UNAUTHORIZED', SESSION_ENDED_MESSAGE],
  ['AUTH_TOKEN_EXPIRED', SESSION_ENDED_MESSAGE],
  ['USER_EMAIL_EXISTS', 'An account with this email already exists. Try signing in instead.'],
  ['VALIDATION_ERROR', "Some details don't look right. Please check them and try again."],
  ['GARMENT_NOT_FOUND', "We can't find this piece."],
  ['AVATAR_NOT_FOUND', "You haven't created an avatar yet."],
  // The API sends RATE_LIMIT_EXCEEDED today; AGENTS/API_DESIGN.md says RATE_LIMITED.
  ['RATE_LIMITED', RATE_LIMITED_MESSAGE],
  ['RATE_LIMIT_EXCEEDED', RATE_LIMITED_MESSAGE],
  ['INTERNAL_ERROR', GENERIC_MESSAGE],
]);

const SESSION_CODES: ReadonlySet<string> = new Set(['UNAUTHORIZED', 'AUTH_TOKEN_EXPIRED']);

export function getErrorKind(error: unknown, context?: ErrorContext): ErrorKind {
  // Offline is never inferred from the error type alone: a TypeError can also be a bug.
  if (context && (context.paused || !context.online)) return 'offline';

  if (error instanceof ApiClientError) {
    // A wrong password is a 401 too, but the user is not signed out: the form shows the message.
    const sessionEnded =
      SESSION_CODES.has(error.code) ||
      (error.status === 401 && error.code !== 'AUTH_INVALID_CREDENTIALS');
    if (sessionEnded) return 'unauthorized';
    if (error.status === 404) return 'notFound';
    return error.status >= 500 ? 'server' : 'client';
  }

  if (error instanceof TypeError) return 'unreachable';
  return 'server';
}

export function getErrorMessage(error: unknown, context?: ErrorContext): string {
  const kind = getErrorKind(error, context);
  if (error instanceof ApiClientError && kind !== 'offline') {
    const byCode = CODE_MESSAGES.get(error.code);
    if (byCode) return byCode;
  }
  return KIND_MESSAGES[kind];
}
