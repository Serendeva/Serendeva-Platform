import type { NestExpressApplication } from '@nestjs/platform-express';

const MAX_HOPS = 10;

/**
 * `TRUST_PROXY_HOPS`: how many reverse proxies sit in front of the API (0 = none, the default). Behind
 * nginx it is 1. Without it `req.ip` is the proxy's address for every client, so every per-IP rate limit
 * is shared by all users; with it set too high (or with no proxy at all) a client could choose its own
 * address through `X-Forwarded-For` and walk around the limits. A bad value fails loudly at startup.
 */
export function parseTrustProxyHops(value: string | undefined): number {
  if (value === undefined || value === '') return 0;
  if (!/^\d+$/.test(value) || Number(value) > MAX_HOPS) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a whole number from 0 to ${MAX_HOPS}, got "${value}"`,
    );
  }
  return Number(value);
}

export function configureProxyTrust(
  app: NestExpressApplication,
  env: Readonly<Record<string, string | undefined>>,
): void {
  const hops = parseTrustProxyHops(env.TRUST_PROXY_HOPS);
  if (hops > 0) app.set('trust proxy', hops);
}
