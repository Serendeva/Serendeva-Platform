import { describe, expect, it } from 'vitest';
import { buildSentryOptions } from './sentry-options';
import { scrubEventOrDrop } from './sentry-scrub';

const DSN = 'https://public@o4512644623040512.ingest.us.sentry.io/4512644628217856';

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
