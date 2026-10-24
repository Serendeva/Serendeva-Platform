import * as Sentry from '@sentry/nestjs';
import type { NodeOptions } from '@sentry/nestjs';
import { buildSentryOptions } from './sentry-options';

/**
 * Starts Sentry when `SENTRY_DSN` is set; otherwise does nothing at all. Returns whether it started.
 * `transport` exists for tests, which capture the envelope instead of sending it.
 */
export function initSentry(
  env: Readonly<Record<string, string | undefined>>,
  transport?: NodeOptions['transport'],
): boolean {
  const options = buildSentryOptions(env);
  if (options === undefined) return false;
  Sentry.init(transport === undefined ? options : { ...options, transport });
  return true;
}
