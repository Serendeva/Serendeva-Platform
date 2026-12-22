import * as Sentry from '@sentry/nextjs';
import {
  SENTRY_DSN,
  SERVER_SESSION_INTEGRATIONS,
  buildSentryOptions,
  withoutIntegrations,
} from '@/lib/sentry/sentry-options';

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
        ...withoutIntegrations(defaults, SERVER_SESSION_INTEGRATIONS),
        // As @sentry/nextjs sets it up, minus sessions: Next.js makes its own request spans.
        Sentry.httpIntegration({ sessions: false, disableIncomingRequestSpans: true }),
      ],
    });
  } else if (process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(options);
  }
}

/** Errors thrown while rendering a page or running middleware. */
export const onRequestError = Sentry.captureRequestError;
