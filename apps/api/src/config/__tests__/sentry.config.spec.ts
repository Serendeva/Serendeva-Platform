import { describe, expect, it } from 'vitest';
import { parseSentryEnv } from '../sentry.config';

describe('parseSentryEnv', () => {
  it('is off, with no tracing, when nothing is set', () => {
    expect(parseSentryEnv({})).toEqual({
      dsn: undefined,
      environment: 'development',
      release: undefined,
      tracesSampleRate: 0,
    });
  });

  it('treats a blank DSN as unset', () => {
    expect(parseSentryEnv({ SENTRY_DSN: '  ' }).dsn).toBeUndefined();
  });

  it('defaults the environment to NODE_ENV and lets SENTRY_ENVIRONMENT win', () => {
    expect(parseSentryEnv({ NODE_ENV: 'production' }).environment).toBe('production');
    expect(
      parseSentryEnv({ NODE_ENV: 'production', SENTRY_ENVIRONMENT: 'staging' }).environment,
    ).toBe('staging');
  });

  it.each([
    ['0.5', 0.5],
    ['1', 1],
    ['7', 1],
    ['-3', 0],
    ['abc', 0],
    ['', 0],
    ['NaN', 0],
    ['Infinity', 0],
  ])('reads the trace sample rate %j as %d (clamped to 0..1, junk means off)', (raw, expected) => {
    expect(parseSentryEnv({ SENTRY_TRACES_SAMPLE_RATE: raw }).tracesSampleRate).toBe(expected);
  });
});
