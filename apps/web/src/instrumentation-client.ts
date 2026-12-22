import * as Sentry from '@sentry/nextjs';
import {
  BROWSER_SESSION_INTEGRATIONS,
  SENTRY_DSN,
  buildSentryOptions,
  withoutIntegrations,
} from '@/lib/sentry/sentry-options';

// Browser errors to Sentry (BL-064), scrubbed before they leave (src/lib/sentry/sentry-scrub.ts).
// Next.js runs this file before the app becomes interactive.
const options = buildSentryOptions({ dsn: SENTRY_DSN, nodeEnv: process.env.NODE_ENV });

if (options) {
  Sentry.init({
    ...options,
    integrations: (defaults) => withoutIntegrations(defaults, BROWSER_SESSION_INTEGRATIONS),
  });
}
