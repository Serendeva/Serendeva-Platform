import { httpIntegration, type NodeOptions } from '@sentry/nestjs';
import { parseSentryEnv } from '../../config/sentry.config';
import { scrubBreadcrumbOrDrop, scrubEventOrDrop } from './sentry-scrub';

/** The default integrations that start release-health sessions (the HTTP one is added back without them). */
const SESSION_INTEGRATIONS: ReadonlySet<string> = new Set(['ProcessSession', 'Http']);

/**
 * The Sentry client options, or `undefined` when `SENTRY_DSN` is not set (then nothing may be started:
 * no client, no network, no process hooks).
 */
export function buildSentryOptions(
  env: Readonly<Record<string, string | undefined>>,
): NodeOptions | undefined {
  const settings = parseSentryEnv(env);
  if (settings.dsn === undefined) return undefined;
  return {
    dsn: settings.dsn,
    environment: settings.environment,
    ...(settings.release !== undefined ? { release: settings.release } : {}),
    // v11 replaced `sendDefaultPii` with `dataCollection`, whose defaults collect EVERYTHING (cookies, all
    // headers, bodies, query values, bound SQL parameters, local variables). Switch every category off
    // (headers: only the two harmless request ones). sentry-scrub.ts enforces the same again on the way out.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ['content-type', 'user-agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    tracesSampleRate: settings.tracesSampleRate,
    // 'stream' (the SDK default) never calls beforeSendTransaction, which would leave transactions unscrubbed.
    traceLifecycle: 'static',
    // Logs and metrics are ours (pino), not Sentry's: nothing of either may leave.
    beforeSendLog: () => null,
    beforeSendMetric: () => null,
    // Release health ("sessions") is switched off at its two sources. Its items carry the client IP and
    // user agent, are built from the request scope rather than the event, and so never pass beforeSend.
    integrations: (defaults) => [
      ...defaults.filter((integration) => !SESSION_INTEGRATIONS.has(integration.name)),
      httpIntegration({ sessions: false }),
    ],
    maxBreadcrumbs: 50,
    beforeSend: scrubEventOrDrop,
    beforeSendTransaction: scrubEventOrDrop,
    beforeBreadcrumb: scrubBreadcrumbOrDrop,
  };
}
