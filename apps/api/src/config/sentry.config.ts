import { registerAs } from '@nestjs/config';

export interface SentrySettings {
  /** Sentry is enabled only when this is a non-empty string. */
  readonly dsn: string | undefined;
  readonly environment: string;
  readonly release: string | undefined;
  /** 0..1. Tracing is off (0) unless asked for. */
  readonly tracesSampleRate: number;
}

type Env = Readonly<Record<string, string | undefined>>;

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

/** A bad or missing rate means "no tracing" (never a boot failure); anything out of range is clamped. */
function parseSampleRate(value: string | undefined): number {
  const raw = nonEmpty(value);
  if (raw === undefined) return 0;
  const rate = Number(raw);
  if (!Number.isFinite(rate)) return 0;
  return Math.min(1, Math.max(0, rate));
}

/**
 * Error-tracking settings from the environment. Pure, because `instrument.ts` runs before Nest (and its
 * config module) exists; the `sentry` config namespace below reads the same function.
 */
export function parseSentryEnv(env: Env): SentrySettings {
  return {
    dsn: nonEmpty(env.SENTRY_DSN),
    environment: nonEmpty(env.SENTRY_ENVIRONMENT) ?? nonEmpty(env.NODE_ENV) ?? 'development',
    release: nonEmpty(env.SENTRY_RELEASE),
    tracesSampleRate: parseSampleRate(env.SENTRY_TRACES_SAMPLE_RATE),
  };
}

export const sentryConfig = registerAs('sentry', () => parseSentryEnv(process.env));
