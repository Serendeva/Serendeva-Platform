import * as Sentry from '@sentry/nestjs';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSentryOptions } from '../sentry-options';
import { initSentry } from '../sentry-init';

const DSN = 'https://public@o0.ingest.sentry.io/0';

function hookCounts(): Record<string, number> {
  return Object.fromEntries(
    ['uncaughtException', 'unhandledRejection', 'SIGTERM', 'SIGINT', 'beforeExit', 'exit'].map(
      (event) => [event, process.listenerCount(event)],
    ),
  );
}

describe('initSentry without a DSN', () => {
  it.each([{}, { SENTRY_DSN: '' }, { SENTRY_DSN: '   ' }])(
    'starts nothing for %j: no client, no process hooks',
    async (env) => {
      const hooksBefore = hookCounts();

      expect(initSentry(env)).toBe(false);

      expect(Sentry.isInitialized()).toBe(false);
      expect(Sentry.getClient()).toBeUndefined();
      expect(hookCounts()).toEqual(hooksBefore);
      // Reporting stays a harmless no-op.
      expect(Sentry.captureException(new Error('x'))).toBeTypeOf('string');
      await expect(Sentry.flush(50)).resolves.toBeDefined();
    },
  );
});

describe('buildSentryOptions', () => {
  it('is undefined without a DSN and defined with one', () => {
    expect(buildSentryOptions({})).toBeUndefined();
    expect(buildSentryOptions({ SENTRY_DSN: DSN })).toMatchObject({ dsn: DSN });
  });

  it('takes environment, release and sample rate from the environment', () => {
    expect(
      buildSentryOptions({
        SENTRY_DSN: DSN,
        NODE_ENV: 'production',
        SENTRY_RELEASE: 'abc1234',
        SENTRY_TRACES_SAMPLE_RATE: '0.25',
      }),
    ).toMatchObject({ environment: 'production', release: 'abc1234', tracesSampleRate: 0.25 });
  });

  it('turns every data-collection category off', () => {
    const options = buildSentryOptions({ SENTRY_DSN: DSN });
    expect(options?.dataCollection).toEqual({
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
    });
  });

  it('scrubs events, transactions and breadcrumbs, and sends no logs or metrics', () => {
    const options = buildSentryOptions({ SENTRY_DSN: DSN });
    expect(options?.traceLifecycle).toBe('static'); // otherwise beforeSendTransaction never runs
    expect(options?.beforeSend).toBeTypeOf('function');
    expect(options?.beforeSendTransaction).toBeTypeOf('function');
    expect(options?.beforeBreadcrumb).toBeTypeOf('function');
    expect(options?.beforeSendLog?.({} as never)).toBeNull();
    expect(options?.beforeSendMetric?.({} as never)).toBeNull();
  });
});

afterEach(async () => {
  await Sentry.close(100);
});
