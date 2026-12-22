import * as Sentry from '@sentry/nextjs';
import { SENTRY_DSN, buildSentryOptions } from '@/lib/sentry/sentry-options';

/** The default integrations that start release-health sessions (the HTTP one is added back without them). */
const SESSION_INTEGRATIONS: ReadonlySet<string> = new Set(['ProcessSession', 'Http']);

/**
 * Server and Edge errors to Sentry (BL-064), scrubbed like the browser's. Next.js calls this once per
 * runtime at start; without a DSN, or outside a production build, nothing starts.
 */
export function register(): void {
  const options = buildSentryOptions({ dsn: SENTRY_DSN, nodeEnv: process.env.NODE_ENV });
  if (!options) return;

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    Sentry.init({
      ...options,
      integrations: (defaults) => [
        ...defaults.filter((integration) => !SESSION_INTEGRATIONS.has(integration.name)),
        Sentry.httpIntegration({ sessions: false }),
      ],
    });
  } else if (process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(options);
  }
}

/** Errors thrown while rendering a page or running middleware. */
export const onRequestError = Sentry.captureRequestError;
