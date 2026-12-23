import { describe, expect, it } from 'vitest';
import {
  BROWSER_SESSION_INTEGRATIONS,
  SERVER_SESSION_INTEGRATIONS,
  buildSentryOptions,
  withoutIntegrations,
} from './sentry-options';
import { scrubEventOrDrop } from './sentry-scrub';

const DSN = 'https://public@o0.ingest.us.sentry.io/1';

describe('buildSentryOptions', () => {
  it('should not start Sentry without a DSN', () => {
    expect(buildSentryOptions({ dsn: undefined, nodeEnv: 'production' })).toBeUndefined();
    expect(buildSentryOptions({ dsn: '', nodeEnv: 'production' })).toBeUndefined();
  });

  it('should not start Sentry outside a production build, so next dev spends no quota', () => {
    expect(buildSentryOptions({ dsn: DSN, nodeEnv: 'development' })).toBeUndefined();
    expect(buildSentryOptions({ dsn: DSN, nodeEnv: 'test' })).toBeUndefined();
  });

  it('should collect nothing personal and scrub every event and breadcrumb', () => {
    const options = buildSentryOptions({ dsn: DSN, nodeEnv: 'production' });

    expect(options?.dsn).toBe(DSN);
    expect(options?.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(options?.beforeSend).toBe(scrubEventOrDrop);
    expect(options?.beforeSendTransaction).toBe(scrubEventOrDrop);
    expect(options?.beforeBreadcrumb).toBeTypeOf('function');
  });

  it('should send no tracing and no replay on the free plan', () => {
    const options = buildSentryOptions({ dsn: DSN, nodeEnv: 'production' }) ?? {};

    expect(options).not.toHaveProperty('tracesSampleRate');
    expect(options).not.toHaveProperty('replaysSessionSampleRate');
    expect(options).not.toHaveProperty('replaysOnErrorSampleRate');
  });
});

describe('withoutIntegrations', () => {
  const named = (...names: string[]): { name: string }[] => names.map((name) => ({ name }));

  it('should remove release-health sessions from the browser defaults', () => {
    const kept = withoutIntegrations(
      named('Breadcrumbs', 'BrowserSession', 'GlobalHandlers'),
      BROWSER_SESSION_INTEGRATIONS,
    );

    expect(kept.map((i) => i.name)).toEqual(['Breadcrumbs', 'GlobalHandlers']);
  });

  it('should remove the session-starting integrations from the server defaults', () => {
    const kept = withoutIntegrations(
      named('Console', 'ProcessSession', 'Http', 'Dedupe'),
      SERVER_SESSION_INTEGRATIONS,
    );

    expect(kept.map((i) => i.name)).toEqual(['Console', 'Dedupe']);
  });
});
