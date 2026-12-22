import type { BrowserOptions } from '@sentry/nextjs';
import { scrubBreadcrumbOrDrop, scrubEventOrDrop } from './sentry-scrub';

/**
 * The web app's Sentry DSN (BL-064). The name is agreed with the Sentry project owner: one DSN per
 * client, kept out of git (`apps/web/.env.local`). Inlined at build time, so the browser bundle,
 * the server and the CSP (src/middleware.ts) all see the same value.
 */
export const SENTRY_DSN: string | undefined = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

export type SharedSentryOptions = Pick<
  BrowserOptions,
  | 'dsn'
  | 'environment'
  | 'dataCollection'
  | 'maxBreadcrumbs'
  | 'beforeSend'
  | 'beforeSendTransaction'
  | 'beforeBreadcrumb'
  | 'beforeSendLog'
>;

export interface SentrySettings {
  readonly dsn: string | undefined;
  /** `process.env.NODE_ENV`: Sentry runs in production builds only, so `next dev` spends none of the free quota. */
  readonly nodeEnv: string | undefined;
}

/**
 * Options shared by the browser, Node and Edge clients, or `undefined` when Sentry must not start (no
 * DSN, or not a production build). Free Developer plan (decision on #180): no tracing, no session
 * replay, nothing personal.
 */
export function buildSentryOptions(settings: SentrySettings): SharedSentryOptions | undefined {
  if (!settings.dsn || settings.nodeEnv !== 'production') return undefined;
  return {
    dsn: settings.dsn,
    environment: settings.nodeEnv,
    // v11's `dataCollection` defaults collect cookies, headers, bodies and query values; switch every
    // category off (headers: two harmless ones). sentry-scrub.ts enforces the same again on the way out.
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
    maxBreadcrumbs: 50,
    beforeSend: scrubEventOrDrop,
    beforeSendTransaction: scrubEventOrDrop,
    beforeBreadcrumb: scrubBreadcrumbOrDrop,
    // Logs stay in the app; none leave for Sentry.
    beforeSendLog: () => null,
  };
}

/** Release health ("sessions") in the browser sends the user agent outside `beforeSend`; not needed. */
export const BROWSER_SESSION_INTEGRATIONS: ReadonlySet<string> = new Set(['BrowserSession']);

/** The server defaults that start sessions; `Http` is added back with sessions off. */
export const SERVER_SESSION_INTEGRATIONS: ReadonlySet<string> = new Set(['ProcessSession', 'Http']);

/** The default integrations minus the named ones. */
export function withoutIntegrations<T extends { readonly name: string }>(
  defaults: readonly T[],
  names: ReadonlySet<string>,
): T[] {
  return defaults.filter((integration) => !names.has(integration.name));
}
