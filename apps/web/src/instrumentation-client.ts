import * as Sentry from '@sentry/nextjs';
import { SENTRY_DSN, buildSentryOptions } from '@/lib/sentry/sentry-options';

// Browser errors to Sentry (BL-064), scrubbed before they leave (src/lib/sentry/sentry-scrub.ts).
// Next.js runs this file before the app becomes interactive.
const options = buildSentryOptions({ dsn: SENTRY_DSN, nodeEnv: process.env.NODE_ENV });

if (options) {
  Sentry.init({
    ...options,
    // Release health ("sessions") sends the user agent outside beforeSend; it is not needed.
    integrations: (defaults) =>
      defaults.filter((integration) => integration.name !== 'BrowserSession'),
  });
}
