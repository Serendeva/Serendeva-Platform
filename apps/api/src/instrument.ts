// Must be the first import of main.ts: Sentry patches http/express/prisma as they load, so it has to
// start before they do. With no SENTRY_DSN this does nothing (no client, no network, no process hooks).
import { initSentry } from './infrastructure/observability/sentry-init';

initSentry(process.env);
